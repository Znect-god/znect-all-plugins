// Real Chromium rendering, local workerd fixture only. No external credentials.
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {createServer as createHttpsServer} from "node:https";
import {X509Certificate,createHash} from "node:crypto";
import {createServer} from "node:http";
import {mkdtemp,readFile,writeFile,readdir,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
import {Readable} from "node:stream";
import {pipeline} from "node:stream/promises";
async function until(fn,label,ms=12000){
 const deadline=Date.now()+ms;
 while(Date.now()<deadline){const result=await fn();if(result)return result;await delay(100);}
 throw Error("Browser acceptance timeout: "+label);
}
export async function browserAcceptance(mf,{edition,web,mcp,projectCount,firstProject,secondProject,managedPages,managedWeb,managedMcp,publicCase,binaryFixture,mixedCase,comparisonFixture,setArtifactPagingFixture}){
 const wizard=await readFile(new URL("../documentation/SETUP_WIZARD.html",import.meta.url),"utf8");
 const dir=await mkdtemp(join(tmpdir(),"cibridge-chrome-"));
 // Loopback only. Forward the browser's real HTTP requests into the same
 // bundled Worker; the fixture outbound allowlist remains active.
 const secure=Boolean(publicCase||managedPages&&managedWeb||binaryFixture||mixedCase);
 let tls,spki;
 if(secure){
  const key=join(dir,"test-key.pem"),cert=join(dir,"test-cert.pem");
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1","-keyout",key,"-out",cert],{stdio:"ignore"});
  tls={key:await readFile(key),cert:await readFile(cert)};
  spki=createHash("sha256").update(new X509Certificate(tls.cert).publicKey.export({type:"spki",format:"der"})).digest("base64");
 }
 const nativeStatuses=[];
 const handler=async(req,res)=>{
  try{
   if(req.method==="GET"&&managedPages&&Object.hasOwn(managedPages,req.url)){res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});res.end(managedPages[req.url]);return;}
   if(req.method==="GET"&&req.url==="/__wizard-test"){res.writeHead(200,{"content-type":"text/html; charset=utf-8","cache-control":"no-store"});res.end(wizard);return;}
   if(!["GET","POST","DELETE"].includes(req.method)){res.writeHead(405);res.end();return;}
   if(!req.url?.startsWith("/")||req.url.startsWith("//")){res.writeHead(400);res.end();return;}
   const chunks=[];for await(const chunk of req)chunks.push(chunk);
   const body=chunks.length?Buffer.concat(chunks):undefined;
   const target=secure?"https://127.0.0.1:"+server.address().port:"http://localhost";
   const response=await mf.dispatchFetch(target+req.url,{method:req.method,headers:{...req.headers,...(publicCase?{"cf-connecting-ip":req.url.startsWith("/public/github-actions/")||req.url.startsWith("/api/v1/github-actions/")||/^Bearer gha-/.test(req.headers.authorization||"")?"192.0.2.42":"192.0.2.41"}:{})},...(body?{body}:{})});
   if(binaryFixture&&["/artifact-transfer/ticket","/artifact-transfer/redeem"].includes(req.url)){
    let stage=null;if(response.status===503){try{const data=await response.clone().json();if(["issue_scope","issue_catalog","issue_seal","redeem_parse","redeem_consume","redeem_dispatch"].includes(data.stage))stage=data.stage;}catch{}}
    nativeStatuses.push({route:req.url,status:response.status,origin_matches:req.headers.origin===target,site:req.headers["sec-fetch-site"]==="same-origin"?"same-origin":"other",type:req.headers["content-type"]?.split(";")[0]??null,stage});
   }
   const headers=Object.fromEntries(response.headers);
   if((/\/artifact-download\?/.test(req.url)||req.url==="/artifact-transfer/redeem")&&response.status===200&&headers["content-type"]==="application/octet-stream"){
    // Preserve the actual binary length, stream through loopback with
    // backpressure. Do not mask a length mismatch by buffering/reframing it.
    res.writeHead(response.status,headers);
    if(response.body)await pipeline(Readable.fromWeb(response.body),res);else res.end();
   }else{
    delete headers["content-encoding"];delete headers["content-length"];
    res.writeHead(response.status,headers);res.end(Buffer.from(await response.arrayBuffer()));
   }
  }catch{if(res.headersSent)res.destroy();else{res.writeHead(500);res.end();}}
 };
 const server=secure?createHttpsServer(tls,handler):createServer(handler);
 let chrome,socket;
 try{
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  const origin=(secure?"https":"http")+"://127.0.0.1:"+server.address().port;
  chrome=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--disable-extensions","--no-first-run","--no-default-browser-check","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+dir,"--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",...(secure?["--ignore-certificate-errors-spki-list="+spki]:[]),"about:blank"],{stdio:"ignore",env:{PATH:process.env.PATH,HOME:dir,LANG:"C.UTF-8"}});
  let launchError=false;chrome.once("error",()=>{launchError=true;});
  const port=await until(async()=>{
   if(launchError||chrome.exitCode!==null)throw Error("Chromium failed to start.");
   try{const p=(await readFile(join(dir,"DevToolsActivePort"),"utf8")).split("\n")[0];return /^\d+$/.test(p)?p:null;}catch{return null;}
  },"Chrome debugger",45000);
  const targets=await until(async()=>{try{const r=await fetch("http://127.0.0.1:"+port+"/json/list",{signal:AbortSignal.timeout(2000)});if(!r.ok)return null;const t=await r.json();return t.some(x=>x.type==="page"&&x.webSocketDebuggerUrl)?t:null;}catch{return null;}},"Chrome page target",15000);
  const target=targets.find(t=>t.type==="page");
  assert.ok(target?.webSocketDebuggerUrl);
  const ws=new URL(target.webSocketDebuggerUrl);
  assert.equal(ws.hostname,"127.0.0.1");assert.equal(ws.port,port);
  socket=new WebSocket(ws.href);
  await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
  let serial=0;const pending=new Map(),errors=[];
  socket.addEventListener("message",event=>{
   const m=JSON.parse(String(event.data));
   if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);if(m.error){const category=/object reference chain|couldn.t be returned by value|cannot return.*by value/i.test(m.error.message??"")?"serialization":/context.*destroyed|cannot find context/i.test(m.error.message??"")?"context_lost":"other";p.reject(Error("CDP command failed: "+p.method+" ["+String(m.error.code)+"/"+category+"]"));}else p.resolve(m.result);}
   else if(m.method==="Runtime.exceptionThrown")errors.push("uncaught_exception");
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++serial,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout: "+method));},15000);
   pending.set(id,{resolve,reject,timer,method});socket.send(JSON.stringify({id,method,params}));
  });
  async function evaluate(expression,userGesture=false){
   const r=await call("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true,userGesture});
   if(r.exceptionDetails)throw Error("Browser expression failed.");
   return r.result.value;
  }
  await call("Runtime.enable");await call("Page.enable");await call("Network.enable");
  await call("Network.setBlockedURLs",{urls:secure?["http://*"]:["https://*","http://localhost:*/*"]});


  async function verifyDurationPair(id,report){
   const expected=report.job_comparison.pairs.filter(p=>p.baseline_duration_ms!==null&&p.current_duration_ms!==null).flatMap(p=>[{value:p.baseline_duration_ms,max:Math.max(1,p.baseline_duration_ms,p.current_duration_ms)},{value:p.current_duration_ms,max:Math.max(1,p.baseline_duration_ms,p.current_duration_ms)}]);
   assert.ok(expected.length>=2,"Measured fixture duration pair");
   const actual=await evaluate("Array.from(document.querySelectorAll('#"+id+" .comparison-duration meter'),m=>({value:m.value,max:m.max}))");
   assert.deepEqual(actual,expected);
   assert.ok(await evaluate("Array.from(document.querySelectorAll('#"+id+" .comparison-duration meter')).every(n=>n.getBoundingClientRect().width>0&&n.getAttribute('aria-hidden')==='true')"));
   assert.ok(await evaluate("document.getElementById("+JSON.stringify(id)+").textContent.includes('Observed duration (ms)')"));
   assert.ok(await evaluate("(()=>{const n=document.createElement('div');window.bridgeAppendDurationPair(n,null,1000);return n.querySelectorAll('meter').length===0&&n.textContent.includes('Not available')&&n.textContent.includes('1000');})()"));
  }

  async function verifyReviewedDownload(button,output){
   const expected=await evaluate("document.getElementById("+JSON.stringify(output)+").textContent");
   assert.ok(expected&&Buffer.byteLength(expected)<=600000,"Reviewed JSON preview missing or oversized");
   const before=new Set(await readdir(dir));
   await call("Page.setDownloadBehavior",{behavior:"allow",downloadPath:dir});
   assert.equal(await evaluate("(()=>{const n=document.getElementById("+JSON.stringify(button)+");if(!n||n.disabled)return false;n.click();return true;})()",true),true);
   const downloaded=await until(async()=>{
    const names=(await readdir(dir)).filter(n=>!before.has(n)&&n.startsWith("znect-ci-report-")&&n.endsWith(".json"));
    for(const name of names){try{const bytes=await readFile(join(dir,name));if(bytes.length===Buffer.byteLength(expected))return {name,bytes};}catch{}}
    return null;
   },"exact reviewed JSON disk download");
   assert.ok(downloaded.bytes.equals(Buffer.from(expected)),"Downloaded report differs from the reviewed preview");
  }
  async function verifyOutputSearch(id,needle){
   const expr="document.getElementById("+JSON.stringify(id)+")",lookup=suffix=>"document.getElementById("+JSON.stringify(id+suffix)+")";
   await until(()=>evaluate("!"+lookup("-tools")+".hidden"),"output tools "+id);
   const original=await evaluate(expr+".textContent");
   const search=async value=>evaluate("(()=>{const n="+lookup("-search")+";n.value="+JSON.stringify(value)+";n.dispatchEvent(new Event('input',{bubbles:true}));return n.value;})()");
   await search(needle.toUpperCase());
   assert.ok(await evaluate(lookup("-matches")+".textContent.toLowerCase().includes("+JSON.stringify(needle.toLowerCase())+")"));
   assert.ok(await evaluate(lookup("-search-status")+".textContent.includes('Matching lines: ')"));
   assert.equal(await evaluate(lookup("-matches")+".querySelectorAll('script,img').length"),0);
   assert.equal(await evaluate(expr+".textContent"),original);
   const root=await call("DOM.getDocument",{depth:0}),node=await call("DOM.querySelector",{nodeId:root.root.nodeId,selector:"#"+id+"-search"});
   const ax=await call("Accessibility.getPartialAXTree",{nodeId:node.nodeId,fetchRelatives:false});
   assert.ok(ax.nodes.some(n=>n.role?.value==="searchbox"&&n.name?.value==="Search displayed output"),"Accessible search name "+id);
   await evaluate("(()=>{const n=document.getElementById('ui-language');n.value='ru';n.dispatchEvent(new Event('change',{bubbles:true}));})()");
   assert.ok(await evaluate(lookup("-search-status")+".textContent.includes('Совпадающие строки: ')"));
   await evaluate("(()=>{const n=document.getElementById('ui-language');n.value='en';n.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await search("no-such-fixture-output-7f6a");
   assert.equal(await evaluate(lookup("-matches")+".hidden&&"+lookup("-search-status")+".textContent.includes('Matching lines: 0')"),true);
   await call("Browser.grantPermissions",{origin,permissions:["clipboardReadWrite","clipboardSanitizedWrite"]});
   await call("Page.bringToFront");
   const point=await evaluate("(()=>{const n="+lookup("-copy")+";n.scrollIntoView({block:'center',behavior:'instant'});n.focus({preventScroll:true});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,enabled:!n.disabled&&!n.hidden};})()");
   assert.ok(point.enabled,"Output copy enabled "+id);
   await call("Input.dispatchMouseEvent",{type:"mousePressed",x:point.x,y:point.y,button:"left",clickCount:1});
   await call("Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x,y:point.y,button:"left",clickCount:1});
   await until(()=>evaluate(lookup("-search-status")+".textContent.includes('Displayed output copied.')"),"output clipboard "+id).catch(async error=>{
    const state=await evaluate("(()=>{const n="+lookup("-copy")+",status="+lookup("-search-status")+".textContent;return {disabled:n.disabled,hidden:n.hidden,focus:document.hasFocus(),secure:isSecureContext,clipboard:!!navigator.clipboard,visibility:document.visibilityState,denied:status==='Clipboard access is unavailable in this browser.'};})()");
    throw Error(error.message+" "+JSON.stringify(state));
   });
   assert.equal(await evaluate("navigator.clipboard.readText()",true),original);
   await search(needle);
  }
  async function verifyOutputReset(id){
   const prefix=JSON.stringify(id);
   assert.equal(await evaluate("(()=>{const id="+prefix+";return document.getElementById(id+'-tools').hidden&&document.getElementById(id+'-search').value===''&&document.getElementById(id+'-matches').textContent===''&&document.getElementById(id+'-search-status').textContent==='';})()"),true);
  }

  async function verifyBrowserBinary(select,click){
   await call("Page.setDownloadBehavior",{behavior:"allow",downloadPath:dir});
   // Exercise actual Chromium native download of the bounded fallback on a
   // mobile-sized viewport. No claim of Android or native file-picker support.
   assert.equal(await evaluate("(()=>{Object.defineProperty(window,'showSaveFilePicker',{configurable:true,value:undefined});return typeof window.showSaveFilePicker==='undefined';})()"),true);
   assert.equal(await click("#job-artifacts"),true);
   await until(()=>evaluate("!document.getElementById('job-download-panel').hidden && !document.getElementById('job-download').disabled"),"binary inventory").catch(async error=>{
    const state=await evaluate("(()=>{const p=document.getElementById('job-artifact-pagination'),f=document.getElementById('job-artifact-filter'),s=document.getElementById('job-status'),a=document.getElementById('job-artifact'),d=document.getElementById('job-download-choice');return {page_visible:!p.hidden,filter_visible:!f.hidden,artifact_count:a.options.length,descriptor_count:d.options.length,status:['Job data loaded.','Partial response — some data may be missing.','Artifact catalog changed or invalid. Reload artifacts.','Request failed.','Loading job data…','Rate limited. Wait before requesting again.'].includes(s.textContent)?s.textContent:'unclassified'};})()");
    throw Error(error.message+" "+JSON.stringify(state));
   });
   assert.equal(await evaluate("document.getElementById('job-download-choice').options.length"),2);
   assert.equal(await evaluate("document.getElementById('job-artifact-filter').hidden"),false);
   assert.equal(await evaluate("document.getElementById('job-artifact').options.length===2&&document.getElementById('job-read-artifact').disabled"),true);
   assert.ok(await evaluate("document.getElementById('job-artifact-meta').textContent.includes('6 B')&&document.getElementById('job-artifact-meta').textContent.includes('Expiry unknown')&&document.getElementById('job-artifact-meta').textContent.includes('Download descriptor returned; access not checked')"));
   const setArtifactSearch=async value=>evaluate("(()=>{const n=document.getElementById('job-artifact-search');n.value="+JSON.stringify(value)+";n.dispatchEvent(new Event('input',{bubbles:true}));return n.value;})()");
   await setArtifactSearch("fixture-no-such-artifact-7f6a");
   assert.equal(await evaluate("document.getElementById('job-download-choice').options.length"),0);
   assert.equal(await evaluate("document.getElementById('job-download').disabled&&document.getElementById('job-download-copy').disabled"),true);
   assert.equal(await evaluate("document.getElementById('job-download-choice').value"),"");
   assert.equal(await evaluate("document.getElementById('job-artifact').options.length===0&&document.getElementById('job-artifact-meta').textContent===''"),true);
   await setArtifactSearch("");
   assert.equal(await evaluate("document.getElementById('job-download-choice').options.length"),2);
   assert.equal(await evaluate("document.getElementById('job-download').disabled"),false);

   await select("ui-language","ru");
   assert.equal(await evaluate("document.getElementById('job-download').textContent"),"Сохранить артефакт");
   assert.ok(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"Artifact panel overflows mobile viewport");
   await select("ui-language","en");
   // The small file still exercises actual browser disk persistence. The
   // separate large candidate uses native form POST without a Blob.
   await select("job-artifact-format","android");
   assert.equal(await evaluate("document.getElementById('job-artifact').options.length===1&&document.getElementById('job-artifact').selectedOptions[0].textContent.includes('large-fixture.apk')&&document.getElementById('job-download-choice').value==='1'"),true);
   await select("job-artifact-format","all");
   await select("job-download-choice","0");
   assert.equal(await evaluate("document.getElementById('job-artifact').value==='0'&&document.getElementById('job-artifact-meta').textContent.includes('6 B')"),true);
   assert.equal(await click("#job-download"),true);
   await until(()=>evaluate("document.getElementById('job-download-status').textContent.includes('Artifact passed to browser downloads')"),"browser artifact download");
   const downloaded=await until(async()=>{try{const bytes=await readFile(join(dir,binaryFixture.filename));return bytes.length===binaryFixture.bytes.length?bytes:null;}catch{return null;}},"actual on-disk artifact");
   assert.deepEqual([...downloaded],binaryFixture.bytes);
   await select("job-artifact","1");
   assert.equal(await evaluate("document.getElementById('job-download-choice').value==='1'&&document.getElementById('job-artifact-meta').textContent.includes('Expiry unknown')"),true);
   assert.equal(await click("#job-download"),true);
   let large;
   try{
    await until(()=>evaluate("!document.getElementById('job-native-form').hidden&&!document.getElementById('job-native-confirm').disabled"),"native ticket prepared");
    assert.equal(await evaluate("document.getElementById('job-native-ticket').value"),"");
    assert.equal(await evaluate("document.getElementById('job-native-form').method"),"post");
    assert.equal(nativeStatuses.filter(x=>x.route==="/artifact-transfer/redeem").length,0);
    // Physical input, not a synthetic click, gives the navigation its own
    // fresh user activation after asynchronous ticket preparation.
    const point=await evaluate("(()=>{const b=document.getElementById('job-native-confirm');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
    await call("Input.dispatchMouseEvent",{type:"mousePressed",x:point.x,y:point.y,button:"left",clickCount:1});
    await call("Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x,y:point.y,button:"left",clickCount:1});
    await until(()=>nativeStatuses.some(x=>x.route==="/artifact-transfer/redeem"),"native POST reached Worker");
    assert.deepEqual(nativeStatuses.map(x=>[x.route,x.status]),[["/artifact-transfer/ticket",201],["/artifact-transfer/redeem",200]]);
    large=await until(async()=>{try{const bytes=await readFile(join(dir,binaryFixture.largeFilename));return bytes.length===binaryFixture.largeSize?bytes:null;}catch{return null;}},"actual native POST artifact",30000);
   }catch(error){console.log(JSON.stringify({e3_native_browser_diagnostic:true,statuses:nativeStatuses,phase:error.message==="Browser acceptance timeout: native ticket prepared"?"prepare":error.message==="Browser acceptance timeout: native POST reached Worker"?"submit":"receive"}));throw error;}
   assert.equal(createHash("sha256").update(large).digest("hex"),binaryFixture.largeHash);
   console.log(JSON.stringify({e3_chromium_binary:true,edition,mobile_viewport:360,exact_disk_bytes:true,native_post_disk_bytes:large.length,native_post_sha256_match:true,native_statuses:nativeStatuses,android_device_verified:false,external_network:false}));
  }
  if(publicCase){
   await call("Emulation.setDeviceMetricsOverride",{width:360,height:800,deviceScaleFactor:1,mobile:true});
   await call("Browser.grantPermissions",{origin,permissions:["clipboardReadWrite","clipboardSanitizedWrite"]});
   const navigate=async(path,id)=>{await call("Page.navigate",{url:origin+path});await until(()=>evaluate("location.pathname==="+JSON.stringify(path)+"&&document.readyState==='complete'&&!!document.getElementById("+JSON.stringify(id)+")"),"public "+path);};
   const click=async id=>evaluate("document.getElementById("+JSON.stringify(id)+").click()",true);
   const set=async(id,value)=>evaluate("document.getElementById("+JSON.stringify(id)+").value="+JSON.stringify(value));

   // Round trip actual exported Blob bytes through an on-disk file and Chromium's file input.
   // The old Web-only fixture used DataTransfer and did not exercise public file restoration.
   async function portable(mode,kind){
    const prefix=mode==="mcp"?"mcp-":"",panel=prefix+"runs-panel",tokenId=prefix+"token",statusId="connection-file-status";
    const pass="fixture strong access password";
    const ready="!document.getElementById("+JSON.stringify(panel)+").hidden&&!document.getElementById("+JSON.stringify(mode==="mcp"?"mcp-connect":"refresh")+").disabled";
    await evaluate("document.querySelector('#connection-file-panel details').open=true;window.fixtureDownloads=[];URL.createObjectURL=b=>{window.fixtureDownloads.push(b.text());return 'blob:fixture';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){}");
    const scope=await evaluate("({project:document.getElementById("+JSON.stringify(prefix+"project")+").value,connection:document.getElementById("+JSON.stringify(prefix+"connection")+").value})");
    const exportedToken=await evaluate("document.getElementById("+JSON.stringify(tokenId)+").value");
    assert.ok(scope.project&&scope.connection&&exportedToken);
    await click("connection-file-export");
    await until(()=>evaluate("window.fixtureDownloads.length===1"),"settings file "+mode+" "+kind);
    const plain=await evaluate("window.fixtureDownloads[0]"),settings=JSON.parse(plain);
    assert.equal(settings.kind,"znect-connection");assert.equal(settings.mode,mode);assert.equal(settings.project_id,scope.project);assert.ok(!plain.includes(exportedToken));
    await set("connection-file-password",pass);await click("connection-access-export");
    await until(()=>evaluate("window.fixtureDownloads.length===2"),"encrypted connection "+mode+" "+kind);
    const raw=await evaluate("window.fixtureDownloads[1]");assert.equal(JSON.parse(raw).mode,mode);assert.ok(!raw.includes(exportedToken)&&!raw.includes(pass));
    await click(prefix+"disconnect");
    assert.ok(await evaluate("document.getElementById("+JSON.stringify(panel)+").hidden&&!document.getElementById("+JSON.stringify(tokenId)+").value"));
    const load=async(text,suffix)=>{
     const path=join(dir,mode+"-"+kind+"-"+suffix+".json");await writeFile(path,text,{mode:0o600});
     const tree=await call("DOM.getDocument",{depth:0}),node=await call("DOM.querySelector",{nodeId:tree.root.nodeId,selector:"#connection-file-input"});
     assert.ok(node.nodeId);await call("DOM.setFileInputFiles",{nodeId:node.nodeId,files:[path]});
    };
    await load(plain,"settings");await click("connection-access-import");
    await until(()=>evaluate("document.getElementById('connection-file-status').textContent==='Settings imported without a key. The saved project is selected at the next login.'"),"settings do not authenticate "+mode);
    assert.ok(await evaluate("document.getElementById("+JSON.stringify(panel)+").hidden"));
    await load(raw,"access");await set("connection-file-password","incorrect password");await click("connection-access-import");
    await until(()=>evaluate("document.getElementById('connection-file-status').textContent==='Wrong password or damaged access file.'"),"wrong password "+mode+" "+kind);
    assert.ok(await evaluate("document.getElementById('connection-file-input').files.length===1&&document.getElementById("+JSON.stringify(panel)+").hidden"));
    // A stale checkbox must not turn a saved Bridge key into a provider token.
    await evaluate("document.getElementById('public-provider-token').checked="+(kind==="saved"?"true":"false"));
    await set("connection-file-password",pass);await click("connection-access-import");
    await until(()=>evaluate("document.getElementById('connection-file-status').textContent==='Connection restored from encrypted file.'&&"+ready),"restore "+mode+" "+kind,20000);
    assert.deepEqual(await evaluate("({project:document.getElementById("+JSON.stringify(prefix+"project")+").value,connection:document.getElementById("+JSON.stringify(prefix+"connection")+").value})"),scope);
    assert.equal(await evaluate("document.getElementById('connection-file-password').value"),"");
    assert.equal(await evaluate("document.getElementById('public-provider-token').checked"),kind==="direct");
    assert.ok(await evaluate("!window.znectPublicTab.read() && !Object.values(localStorage).some(v=>v.includes('circleci-web:')||v.includes('circleci-mcp:'))"));
   }
   const prepare=async()=>{
    await navigate("/","public-create");
    await evaluate("document.getElementById('ui-language').value='en';document.getElementById('ui-language').dispatchEvent(new Event('change'))");
    await set("public-circle",publicCase.secret);await set("public-manual-web",publicCase.browserWeb);await set("public-manual-mcp",publicCase.browserMcp);
    await evaluate("(()=>{const n=document.querySelectorAll('#public-rows fieldset input');const values="+JSON.stringify([publicCase.name,"https://github.com/Example/"+publicCase.name,publicCase.slug])+";n.forEach((v,i)=>v.value=values[i]);})()");
   };
   const create=async()=>{
    await prepare();await click("public-create");
    await until(()=>evaluate("!document.getElementById('public-created').hidden"),"public session creation");
    assert.ok(await evaluate("document.getElementById('public-web').value.length===129&&document.getElementById('public-mcp').value.length===129"));
   };
   const copy=async(mode)=>{
    await call("Page.bringToFront");
    const point=await evaluate("(()=>{const n=document.getElementById('copy-"+mode+"');n.scrollIntoView({block:'center'});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
    await call("Input.dispatchMouseEvent",{type:"mousePressed",...point,button:"left",clickCount:1});
    await call("Input.dispatchMouseEvent",{type:"mouseReleased",...point,button:"left",clickCount:1});
    // Optional UI read-back depends on browser permissions. The independent
    // real clipboard equality assertion below remains mandatory.
    await until(()=>evaluate("['MCP key copied (129 characters).','Web key copied (129 characters).','Clipboard verified: full key matches.','Clipboard mismatch. Copy the full key again.','Clipboard unavailable. Copy the entire selected key (129 characters).'].includes(document.getElementById('public-status').textContent)"),"clipboard operation "+mode);
    const diagnostic=await evaluate("(async()=>{const status=document.getElementById('public-status').textContent;try{const v=await navigator.clipboard.readText();return {status,length:v.length,matches:v===document.getElementById('public-"+mode+"').value};}catch(e){return {status,readError:e.name,focused:document.hasFocus()};}})()",true);
    assert.ok(diagnostic.matches&&diagnostic.length===129,"Real clipboard check failed: "+JSON.stringify(diagnostic));
   };
   const paste=async(id)=>{
    await evaluate("(()=>{const n=document.getElementById("+JSON.stringify(id)+");n.focus();n.select();})()");
    await call("Input.dispatchKeyEvent",{type:"rawKeyDown",key:"v",code:"KeyV",windowsVirtualKeyCode:86,nativeVirtualKeyCode:86,modifiers:2});
    await call("Input.dispatchKeyEvent",{type:"keyUp",key:"v",code:"KeyV",windowsVirtualKeyCode:86,nativeVirtualKeyCode:86,modifiers:2});
    await until(()=>evaluate("document.getElementById("+JSON.stringify(id)+").value.length===129"),"native clipboard paste");
    assert.ok(await evaluate("document.getElementById('public-key-diagnostic').textContent.includes('129')"));
   };
   await prepare();
   // Check the native accessible group names, not merely visible legend text.
   const publicGroup=async(n,name)=>{
    const tree=await call("DOM.getDocument",{depth:0}),node=await call("DOM.querySelector",{nodeId:tree.root.nodeId,selector:"#public-rows fieldset:nth-child("+n+")"});
    assert.ok(node.nodeId);
    const ax=await call("Accessibility.getPartialAXTree",{nodeId:node.nodeId,fetchRelatives:false});
    assert.ok(ax.nodes.some(x=>x.role?.value==="group"&&x.name?.value===name),"Public project group accessible name");
   };
   await publicGroup(1,"Project number 1");
   await click("public-add");
   await publicGroup(2,"Project number 2");
   assert.equal(await evaluate("document.activeElement===document.querySelector('#public-rows fieldset:nth-child(2) input')"),true);
   await evaluate("document.getElementById('ui-language').value='ru';document.getElementById('ui-language').dispatchEvent(new Event('change'))");
   await publicGroup(2,"Проект № 2");
   await evaluate("document.getElementById('ui-language').value='en';document.getElementById('ui-language').dispatchEvent(new Event('change'))");
   await evaluate("document.querySelector('#public-rows fieldset:nth-child(2) button').click()");
   assert.equal(await evaluate("document.querySelectorAll('#public-rows fieldset').length===1&&document.activeElement===document.getElementById('public-add')"),true);
   // Only intercept the discovery endpoint: saved-session and auth tests below remain real workerd requests.
   await evaluate("window.__originalDiscoveryFetch=window.fetch;window.fetch=async(url,init)=>String(url)==='/public/discover'?Response.json({organizations:[{id:'org',name:'Example',slug:'gh/Example'}],projects:JSON.parse(init.body).orgId?[{id:'one',name:'One',circleProject:'gh/Example/one',repository:'https://github.com/Example/one'},{id:'two',name:'Two',circleProject:'gh/Example/two',repository:''},{id:'bad',name:'Unresolved',circleProject:'',repository:''}]:[],complete:true}):window.__originalDiscoveryFetch(url,init)");
   await click("public-org-find");
   await until(()=>evaluate("document.getElementById('public-orgs').options.length===1&&!document.getElementById('public-project-find').disabled"),"public organization search");
   await click("public-project-find");
   await until(()=>evaluate("document.querySelectorAll('#public-results input').length===3&&!document.getElementById('public-project-find').disabled"),"public project discovery");
   assert.equal(await evaluate("document.querySelector('#public-results input[data-project=bad]').disabled"),true);
   assert.equal(await evaluate("document.getElementById('public-project-append').disabled"),true);
   await evaluate("document.querySelector('#public-results input[data-project=one]').parentElement.querySelector('span').click();document.querySelector('#public-results input[data-project=two]').click()");
   assert.equal(await evaluate("document.querySelectorAll('#public-results input:checked').length"),2);
   await click("public-project-append");
   assert.equal(await evaluate("document.querySelectorAll('#public-rows fieldset').length"),3);
   assert.equal(await evaluate("document.querySelectorAll('#public-rows fieldset')[2].querySelectorAll('input')[1].value"),"");
   await publicGroup(3,"Project number 3");
   assert.equal(await evaluate("document.activeElement===document.querySelector('#public-rows fieldset:nth-child(2) input')"),true);
   console.log(JSON.stringify({e8_public_project_groups:true,localized_accessible_names:true,manual_add_focus:true,remove_focus:true,discovery_focus:true,android_device_verified:false}));
   await click("public-project-find");
   await until(()=>evaluate("document.querySelectorAll('#public-results input').length===3&&!document.getElementById('public-project-find').disabled"),"public discovery before credential change");
   await evaluate("document.getElementById('public-circle').dispatchEvent(new Event('input'))");
   assert.equal(await evaluate("document.querySelectorAll('#public-results input').length"),0);
   assert.equal(await evaluate("document.getElementById('public-project-append').disabled"),true);
   await evaluate("window.fetch=async(url,init)=>String(url)==='/public/discover'?Response.json({error:'circleci_token_invalid',stage:'organizations',upstream_status:401},{status:422}):window.__originalDiscoveryFetch(url,init)");
   await click("public-org-find");
   await until(()=>evaluate("document.getElementById('public-status').textContent==='CircleCI rejected the API token (401)'"),"public sanitized discovery error");
   await evaluate("window.fetch=window.__originalDiscoveryFetch;delete window.__originalDiscoveryFetch");
   await evaluate("Array.from(document.querySelectorAll('#public-rows fieldset')).slice(1).forEach(n=>n.remove())");
   // Public save diagnostics are localized and a shared rate limit stops the second registration.
   await evaluate("window.__originalVerificationFetch=window.fetch;window.__verificationCalls=0;window.fetch=async(url,init)=>String(url)==='/public/connection/web'||String(url)==='/public/connection/mcp'?(window.__verificationCalls++,Response.json({error:'rate_limited',project_number:1,stage:'runs',upstream_status:429},{status:429})):window.__originalVerificationFetch(url,init)");
   await evaluate("document.getElementById('public-access-keys').open=true;document.getElementById('public-retain').checked=true");
   await click("public-save-both");
   await until(()=>evaluate("document.getElementById('public-save-both-status').textContent==='Neither key could be verified. Check both results.'"),"public pair rate limit");
   assert.equal(await evaluate("window.__verificationCalls"),1);
   assert.ok(await evaluate("document.getElementById('public-save-web-status').textContent.includes('Project number 1')&&document.getElementById('public-save-web-status').textContent.includes('Build access verification')"));
   assert.ok(await evaluate("document.getElementById('public-save-mcp-status').textContent.includes('Not attempted')"));
   await evaluate("window.fetch=window.__originalVerificationFetch;delete window.__originalVerificationFetch;document.getElementById('public-access-keys').open=false;document.getElementById('public-retain').checked=false");
   assert.ok(await evaluate("!document.getElementById('public-access-keys').open&&document.getElementById('public-manual-web').getBoundingClientRect().height===0"));
   await evaluate("document.getElementById('public-access-keys').querySelector('summary').click()");
   assert.ok(await evaluate("document.getElementById('public-access-keys').open"));
   await set("public-circle","");await set("public-manual-web","7".repeat(64));
   await click("public-save-web-verify");
   await until(()=>evaluate("document.getElementById('public-save-web-status').textContent==='No active registration for this key in this mode on this server.'"),"unknown existing key without API token");
   await set("public-circle",publicCase.secret);await set("public-manual-web","");await set("public-manual-mcp","");
   await click("public-save-web-generate");await click("public-save-mcp-generate");
   const generated=await evaluate("({web:document.getElementById('public-manual-web').value,mcp:document.getElementById('public-manual-mcp').value})");
   assert.match(generated.web,/^[a-f0-9]{64}$/);assert.match(generated.mcp,/^[a-f0-9]{64}$/);assert.notEqual(generated.web,generated.mcp);
   publicCase.browserWeb=generated.web;publicCase.browserMcp=generated.mcp;
   await evaluate("document.getElementById('public-retain').checked=true");
   await click("public-save-web");
   await until(()=>evaluate("document.getElementById('public-status').textContent==='Web connection saved. You can now sign in using only your Web key.'"),"save independent Web");
   await click("public-save-mcp");
   await until(()=>evaluate("document.getElementById('public-status').textContent==='MCP connection saved. You can now sign in using only your MCP key.'"),"save independent MCP");
   assert.ok(await evaluate("!window.znectPublicTab.read()"));
   assert.ok(await evaluate("document.getElementById('public-manual-web').value.length===64&&document.getElementById('public-manual-mcp').value.length===64"));
   await set("public-circle","");
   await click("public-save-web-verify");
   await until(()=>evaluate("document.getElementById('public-save-web-status').textContent==='Independent key verified on this server.'"),"verify existing saved Web key without API token");
   await click("public-save-mcp-verify");
   await until(()=>evaluate("document.getElementById('public-save-mcp-status').textContent==='Independent key verified on this server.'"),"verify existing saved MCP key without API token");
   await call("Page.bringToFront");
   const copyPoint=await evaluate("(()=>{const n=document.getElementById('public-save-web-copy');n.scrollIntoView({block:'center'});const r=n.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
   await call("Input.dispatchMouseEvent",{type:"mousePressed",...copyPoint,button:"left",clickCount:1});
   await call("Input.dispatchMouseEvent",{type:"mouseReleased",...copyPoint,button:"left",clickCount:1});
   await until(()=>evaluate("document.getElementById('public-save-web-status').textContent==='64-character key copied. Keep it in a safe place.'"),"copy generated Web key");
   assert.ok(await evaluate("(async()=>{const v=await navigator.clipboard.readText();return v.length===64&&v===document.getElementById('public-manual-web').value;})()",true));
   await navigate("/connect/web","connect");await set("token",publicCase.browserWeb);await click("connect");
   await until(()=>evaluate("!document.getElementById('runs-panel').hidden&&!document.getElementById('refresh').disabled"),"saved Web without API session");
   if(binaryFixture){
    const select=async(id,value)=>evaluate("(()=>{const n=document.getElementById("+JSON.stringify(id)+");n.value="+JSON.stringify(value)+";n.dispatchEvent(new Event('change',{bubbles:true}));return n.value;})()");
    const clickSelector=async selector=>evaluate("(()=>{const n=document.querySelector("+JSON.stringify(selector)+");if(!n||n.disabled)return false;n.click();return true;})()",true);
    await until(()=>evaluate("!!document.querySelector('#runs button')"),"Public artifact run");
    assert.equal(await clickSelector("#runs button"),true);
    await until(()=>evaluate("!!document.querySelector('#details .job button')"),"Public artifact job");
    assert.equal(await clickSelector("#details .job button"),true);
    await until(()=>evaluate("!document.getElementById('job-panel').hidden&&!document.getElementById('job-artifacts').disabled"),"Public artifact controls");
    await verifyBrowserBinary(select,clickSelector);
   }
   await portable("web","saved");
   await navigate("/connect/mcp","mcp-connect");await set("mcp-token",publicCase.browserMcp);await click("mcp-connect");
   await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden&&!document.getElementById('mcp-connect').disabled"),"saved MCP without API session");
   await portable("mcp","saved");
   await create();const temporaryWeb=await evaluate("document.getElementById('public-web').value");
   // Recover an additional saved key from the active session; no CircleCI input remains.
   const recovered="3".repeat(64), externalMcp="4".repeat(64);
   assert.ok(await evaluate("document.getElementById('public-circle').value===''"));
   await evaluate("document.getElementById('public-recover-consent').checked=true");
   await set("public-recover-web-key",recovered);await set("public-recover-mcp-key",externalMcp);
   await click("public-recover-both");
   await until(()=>evaluate("document.getElementById('public-recover-both-status').textContent==='Both keys are registered and verified. Open Web or MCP access.'"),"import external Web and MCP keys");
   await click("public-recover-both");
   await until(()=>evaluate("document.getElementById('public-recover-both-status').textContent==='Both keys are registered and verified. Open Web or MCP access.'&&!document.getElementById('public-recover-both').disabled"),"retry external-key import safely");
   assert.ok(await evaluate("document.getElementById('public-recover-web-status').textContent.includes('already saved')&&document.getElementById('public-recover-mcp-status').textContent.includes('already saved')"));
   assert.ok(await evaluate("Boolean(document.getElementById('public-delete').compareDocumentPosition(document.getElementById('public-recover-web-key'))&Node.DOCUMENT_POSITION_FOLLOWING)"));
   // A bad manual attempt must not erase the other mode's stored capability.
   await navigate("/connect/mcp","mcp-connect");
   await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden&&!document.getElementById('mcp-connect').disabled"),"automatic MCP");
   await set("mcp-token","a".repeat(63));await click("mcp-connect");
   assert.ok(await evaluate("!!window.znectPublicTab.read()"));
   assert.ok(await evaluate("document.getElementById('public-key-diagnostic').textContent.includes('63')"));
   await navigate("/connect/web","connect");
   await until(()=>evaluate("!document.getElementById('runs-panel').hidden&&!document.getElementById('refresh').disabled"),"Web remains available after bad MCP key");
   await navigate("/","copy-mcp");await copy("mcp");
   await evaluate("sessionStorage.clear()");
   await navigate("/connect/mcp","mcp-connect");
   assert.ok(await evaluate("document.getElementById('mcp-runs-panel').hidden&&!window.znectPublicTab.read()"));
   await paste("mcp-token");await click("mcp-connect");
   await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden&&!document.getElementById('mcp-connect').disabled"),"independent pasted MCP");
   await navigate("/connect/web","connect");
   await set("token",publicCase.browserWeb);await click("connect");
   await until(()=>evaluate("!document.getElementById('runs-panel').hidden&&!document.getElementById('refresh').disabled"),"existing manually entered Web key");
   await navigate("/connect/mcp","mcp-connect");await set("mcp-token",publicCase.browserMcp);await click("mcp-connect");
   await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden&&!document.getElementById('mcp-connect').disabled"),"existing manually entered MCP key");
   await navigate("/","public-revoke");await set("public-revoke-key",temporaryWeb);await click("public-revoke");
   await until(()=>evaluate("document.getElementById('public-status').textContent==='Session deleted. Both keys are revoked for future requests.'"),"revoke existing browser session");
   await navigate("/connect/web","connect");await set("token",recovered);await click("connect");
   await until(()=>evaluate("!document.getElementById('runs-panel').hidden&&!document.getElementById('refresh').disabled"),"recovered Web after temporary revocation");
   await navigate("/connect/mcp","mcp-connect");await set("mcp-token",publicCase.browserMcp);await click("mcp-connect");
   await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden&&!document.getElementById('mcp-connect').disabled"),"saved MCP after temporary revocation");
   await navigate("/connect/mcp","mcp-connect");await set("mcp-token",externalMcp);await click("mcp-connect");
   await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden&&!document.getElementById('mcp-connect').disabled"),"externally supplied MCP after temporary revocation");
   await create();await copy("web");await evaluate("sessionStorage.clear()");
   await navigate("/connect/web","connect");
   assert.ok(await evaluate("document.getElementById('runs-panel').hidden&&!window.znectPublicTab.read()"));
   await paste("token");await click("connect");
   await until(()=>evaluate("!document.getElementById('runs-panel').hidden&&!document.getElementById('refresh').disabled"),"independent pasted Web");
   await navigate("/connect/web","connect");
   await evaluate("document.getElementById('public-provider-token').checked=true");
   await set("token",publicCase.directWeb);await click("connect");
   await until(()=>evaluate("!document.getElementById('runs-panel').hidden&&!document.getElementById('refresh').disabled"),"direct CircleCI Web without registration");
   assert.equal(await evaluate("document.getElementById('project').value"),"cc-"+publicCase.directWebProject);
   assert.equal(await evaluate("window.znectPublicTab.read()"),null);
   await portable("web","direct");
   await navigate("/connect/mcp","mcp-connect");
   await evaluate("document.getElementById('public-provider-token').checked=true");
   await set("mcp-token",publicCase.directMcp);await click("mcp-connect");
   await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden&&!document.getElementById('mcp-connect').disabled"),"direct CircleCI MCP without registration");
   assert.equal(await evaluate("document.getElementById('mcp-project').value"),"cc-"+publicCase.directMcpProject);
   assert.equal(await evaluate("window.znectPublicTab.read()"),null);
   await portable("mcp","direct");
   if(publicCase.github){
    const fixture=publicCase.github;
    for(const mode of ["web","mcp"]){
     await navigate("/connect/"+mode,"gha-panel");
     await evaluate("document.getElementById('gha-panel').open=true;document.getElementById('gha-create-panel').open=true;document.getElementById('ui-language').value='en';document.getElementById('ui-language').dispatchEvent(new Event('change'))");
     await set("gha-repository",fixture.repository);await set("gha-repository-id",String(fixture.repositoryId));await set("gha-pat",fixture.token);
     if(mode==="mcp")await evaluate("document.getElementById('gha-retain').checked=true");
     await click("gha-create");
     await until(()=>evaluate("!document.getElementById('gha-browser').hidden&&!document.getElementById('gha-connect').disabled&&document.getElementById('gha-runs').children.length===2"),"GitHub UI "+mode,20000).catch(async error=>{
      const state=await evaluate("(()=>{const t=document.getElementById('gha-status').textContent;return {status:['Checking access…','GitHub data loaded.','Invalid GitHub response.','GitHub request failed.','GitHub connection created. Copy your key.','Invalid GitHub key or configuration.','GitHub request cancelled.','GitHub access or report could not be verified.','Rate limited. Wait before requesting again.'].includes(t)?t:'unclassified',visible:!document.getElementById('gha-browser').hidden,busy:document.getElementById('gha-connect').disabled,runs:document.getElementById('gha-runs').children.length};})()");
      throw Error(error.message+" "+JSON.stringify(state));
     });
     const key=await evaluate("document.getElementById('gha-key').value");
     assert.ok(key.startsWith(mode==="mcp"?"gha-saved-mcp:":"gha-web:"));assert.ok(await evaluate("document.getElementById('gha-pat').value===''"));
     assert.equal(await evaluate("document.getElementById('gha-scope').textContent"),fixture.repository);
     assert.equal(await evaluate("document.getElementById('workspace-scope-list').textContent"),"GitHub Actions · "+fixture.repository);
     assert.ok(await evaluate("!Object.values(localStorage).concat(Object.values(sessionStorage)).some(v=>v.includes('gha-web:')||v.includes('gha-saved-mcp:')||v.includes('github_pat_fixture_'))"));
     await evaluate("document.getElementById('gha-runs').querySelector('button').click()");
     await click("gha-jobs");await until(()=>evaluate("document.getElementById('gha-items').children.length===1&&!document.getElementById('gha-jobs').disabled"),"GitHub jobs "+mode);
     await evaluate("document.getElementById('gha-items').querySelector('button').click()");
     await until(()=>evaluate("document.getElementById('gha-output').textContent.includes('error: fixture alpha')&&!document.getElementById('gha-jobs').disabled"),"GitHub logs "+mode);
     assert.ok(await evaluate("!document.getElementById('gha-output').textContent.includes('github_pat_fixture_')&&document.getElementById('gha-steps').textContent.includes('Unit tests')"));
     await verifyOutputSearch("gha-output","error: fixture alpha");
     await click("gha-diagnose");
     await until(()=>evaluate("!document.getElementById('gha-analysis').hidden&&!document.getElementById('gha-analysis-copy').disabled"),"GitHub structured diagnostic "+mode);
     const envelope=await evaluate("JSON.parse(document.getElementById('gha-output').textContent)");
     assert.equal(envelope.provider,"github-actions");assert.equal(envelope.project_id,"project-1");assert.equal(envelope.connection_id,"github-actions");assert.equal(envelope.read_only,true);assert.equal(envelope.data_trust,"untrusted_ci_output");assert.ok(envelope.network_budget);const diagnosis=envelope.result;
     assert.equal(diagnosis.incomplete,true);assert.equal(diagnosis.step_logs_verified,false);
     assert.equal(diagnosis.intelligent_diagnostics.evidence[0].step_num,null);
     assert.equal(diagnosis.intelligent_diagnostics.evidence[0].stream,"combined");
     assert.ok(await evaluate("document.getElementById('gha-analysis-summary').textContent.includes('Root cause is unconfirmed')&&document.getElementById('gha-analysis-summary').textContent.includes('Combined log excerpt')"));
     assert.ok(await evaluate("document.getElementById('gha-analysis-size').textContent.includes('Report size')"));
     assert.equal(await evaluate("document.getElementById('gha-output-copy').hidden&&document.getElementById('gha-output-search').value===''"),true);
     assert.ok(await evaluate("Array.from(document.querySelectorAll('#gha-panel summary')).filter(n=>n.getClientRects().length).every(n=>n.getBoundingClientRect().height>=43.9)"));
     const baselineId="gha-run:"+fixture.baseline+":2",currentId="gha-run:"+fixture.run+":2";
     assert.equal(await evaluate("(()=>{const n=document.getElementById('gha-baseline');n.value="+JSON.stringify(baselineId)+";n.dispatchEvent(new Event('change',{bubbles:true}));return n.value;})()"),baselineId);
     await click("gha-compare");
     await until(()=>evaluate("!document.getElementById('gha-analysis').hidden&&!document.getElementById('gha-analysis-copy').disabled&&document.getElementById('gha-output').textContent.includes('comparison_version')"),"GitHub two-run comparison "+mode);
     const comparisonEnvelope=await evaluate("JSON.parse(document.getElementById('gha-output').textContent)");
     assert.equal(comparisonEnvelope.provider,"github-actions");assert.equal(comparisonEnvelope.project_id,"project-1");assert.equal(comparisonEnvelope.connection_id,"github-actions");
     assert.equal(comparisonEnvelope.result.baseline_run_id,baselineId);assert.equal(comparisonEnvelope.result.current_run_id,currentId);
     assert.equal(comparisonEnvelope.result.resolution_verified,false);
     assert.ok(comparisonEnvelope.result.findings.some(f=>f.status==="repeated"));
     await verifyDurationPair("gha-analysis-summary",comparisonEnvelope.result);
     await verifyReviewedDownload("gha-analysis-save","gha-output");
     await evaluate("(()=>{const n=document.getElementById('gha-baseline');n.value='';n.dispatchEvent(new Event('change',{bubbles:true}));})()");
     assert.equal(await evaluate("document.getElementById('gha-analysis').hidden&&document.getElementById('gha-analysis-summary').children.length===0&&document.getElementById('gha-analysis-copy').disabled&&document.getElementById('gha-analysis-save').disabled&&document.getElementById('gha-output').textContent===''&&document.getElementById('gha-compare').disabled"),true);
     await verifyOutputReset("gha-output");


     await click("gha-artifacts");await until(()=>evaluate("document.getElementById('gha-items').textContent.includes('test-results')&&!document.getElementById('gha-artifacts').disabled"),"GitHub artifact page "+mode);
     assert.equal(await evaluate("document.getElementById('gha-analysis').hidden&&document.getElementById('gha-analysis-summary').children.length===0&&document.getElementById('gha-analysis-copy').disabled"),true);
     await evaluate("document.getElementById('gha-items').querySelector('button').click()");
     await until(()=>evaluate("document.getElementById('gha-output').textContent.includes('archive_sha256_verified')&&!document.getElementById('gha-artifacts').disabled"),"GitHub test summary "+mode);
     assert.equal(await evaluate("document.getElementById('gha-artifact-filter').hidden"),false);
     const filterPage=async value=>evaluate("(()=>{const n=document.getElementById('gha-artifact-search');n.value="+JSON.stringify(value)+";n.dispatchEvent(new Event('input',{bubbles:true}));return n.value;})()");
     await filterPage("fixture-no-such-name-7f6a");
     assert.equal(await evaluate("document.getElementById('gha-items').children.length"),0);
     assert.equal(await evaluate("document.getElementById('gha-text-controls').hidden&&document.getElementById('gha-native-form').hidden&&document.getElementById('gha-output').textContent===''"),true);
     await filterPage("TEST-RESULTS");
     assert.equal(await evaluate("document.querySelectorAll('[data-gha-inspect]').length"),1);
     await evaluate("(()=>{const n=document.getElementById('gha-artifact-availability');n.value='expired';n.dispatchEvent(new Event('change'));})()");
     assert.equal(await evaluate("document.getElementById('gha-items').children.length"),0);
     await evaluate("(()=>{const n=document.getElementById('gha-artifact-availability');n.value='all';n.dispatchEvent(new Event('change'));})()");
     await filterPage("");
     await evaluate("document.querySelector('[data-gha-inspect]').click()");
     await until(()=>evaluate("document.getElementById('gha-output').textContent.includes('archive_sha256_verified')&&!document.getElementById('gha-artifacts').disabled"),"GitHub filtered artifact identity "+mode);

     assert.equal(await evaluate("JSON.parse(document.getElementById('gha-output').textContent).summary.failed"),1);
     if(mode==="web"){
      const start=nativeStatuses.length;
      await call("Page.setDownloadBehavior",{behavior:"allow",downloadPath:dir});
      await evaluate("document.querySelector('[data-gha-download]').click()",true);
      await until(()=>evaluate("!document.getElementById('gha-native-form').hidden&&!document.getElementById('gha-native-confirm').disabled"),"GitHub native ticket prepared",20000);
      assert.equal(await evaluate("document.getElementById('gha-native-ticket').value"),"");
      const point=await evaluate("(()=>{const b=document.getElementById('gha-native-confirm');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
      await call("Input.dispatchMouseEvent",{type:"mousePressed",x:point.x,y:point.y,button:"left",clickCount:1});
      await call("Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x,y:point.y,button:"left",clickCount:1});
      await until(()=>nativeStatuses.length>=start+2,"GitHub native redeem",20000);
      assert.deepEqual(nativeStatuses.slice(start).map(x=>[x.route,x.status]),[["/artifact-transfer/ticket",201],["/artifact-transfer/redeem",200]]);
      const zip=await until(async()=>{try{const bytes=await readFile(join(dir,"github-actions-"+fixture.run+"-"+fixture.artifact+".zip"));return bytes.length===fixture.zipSize?bytes:null;}catch{return null;}},"GitHub ZIP saved to disk",30000);
      assert.equal(createHash("sha256").update(zip).digest("hex"),fixture.zipHash);
      console.log(JSON.stringify({e5_github_native_chromium:true,bytes:zip.length,sha256_match:true,external_network:false,android_device_verified:false}));
     }else assert.equal(await evaluate("document.querySelectorAll('[data-gha-download]').length"),0);
     await evaluate("document.getElementById('ui-language').value='ru';document.getElementById('ui-language').dispatchEvent(new Event('change'))");
     assert.equal(await evaluate("document.getElementById('gha-create').textContent"),"Создать подключение GitHub");
     assert.ok(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"GitHub panel overflows mobile viewport");
     await evaluate("document.getElementById('ui-language').value='en';document.getElementById('ui-language').dispatchEvent(new Event('change'))");
     await click("gha-disconnect");assert.ok(await evaluate("document.getElementById('gha-browser').hidden&&document.getElementById('gha-key').value===''"));
     assert.equal(await evaluate("document.getElementById('workspace-scope-list').hidden&&document.getElementById('workspace-scope-list').textContent===''&&!document.getElementById('workspace-scope-empty').hidden"),true);
     assert.equal(await evaluate("document.getElementById('gha-artifact-filter').hidden&&document.getElementById('gha-artifact-search').value===''&&document.getElementById('gha-items').children.length===0"),true);
     await set("gha-key",key);await click("gha-connect");
     await until(()=>evaluate("!document.getElementById('gha-browser').hidden&&!document.getElementById('gha-connect').disabled"),"GitHub pasted key "+mode);
     await evaluate("window.confirm=()=>true");await click("gha-revoke");
     await until(()=>evaluate("document.getElementById('gha-status').textContent==='GitHub connection revoked.'"),"GitHub revoke "+mode);
     await set("gha-key",key);await click("gha-connect");
     await until(()=>evaluate("document.getElementById('gha-browser').hidden&&!document.getElementById('gha-connect').disabled"),"GitHub revoked key "+mode);
    }
    console.log(JSON.stringify({e5_github_public_chromium:true,structured_diagnostics:true,local_output_search_copy:true,accessible_search_name:true,workspace_scope_status:true,github_two_run_comparison:true,measured_duration_visualization:true,comparison_baseline_reset:true,github_summary_minimum_touch_target_px:44,artifact_page_filter:true,artifact_scope_reset:true,web_and_mcp:true,mobile_viewport:360,saved_mcp:true,log_redaction:true,junit:true,ru:true,no_browser_key_storage:true,revocation:true,external_network:false,android_device_verified:false}));
   }
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({direct_provider_web:true,direct_provider_mcp:true,direct_provider_isolation:true,public_https_chromium:true,web_and_mcp_encrypted_file_restore:true,saved_and_direct_keys:true,actual_file_input:true,wrong_password_retry_without_reselect:true,native_clipboard_copy_paste:true,manual_web:true,manual_mcp:true,existing_web_and_mcp_keys:true,independent_saved_connections:true,recovery_without_circleci_reentry:true,save_confirmation:true,secure_key_generation:true,generated_key_copy_and_login:true,collapsed_key_management:true,existing_key_check_without_circleci:true,external_key_pair_import:true,external_key_retry_preserves_config:true,invalid_input_preserves_session:true,android_device_verified:false,external_network:false}));
   return;
  }
  if(mixedCase){
   await call("Emulation.setDeviceMetricsOverride",{width:360,height:800,deviceScaleFactor:1,mobile:true});
   const select=async(id,value)=>evaluate("(()=>{const n=document.getElementById("+JSON.stringify(id)+");n.value="+JSON.stringify(value)+";n.dispatchEvent(new Event('change',{bubbles:true}));return n.value;})()");
   for(const mode of edition==="combined"?["web","mcp"]:["web"]){
    await call("Page.navigate",{url:origin+(mode==="web"?"/":"/connect/mcp")});
    await until(()=>evaluate("document.readyState==='complete'&&!!document.getElementById('gha-panel')"),"mixed provider page");
    assert.ok(await evaluate("document.getElementById('gha-public-controls').hidden&&document.getElementById('gha-browser').hidden"));
    await select("ui-language","en");
    const id=mode==="web"?"token":"mcp-token",connect=mode==="web"?"connect":"mcp-connect",disconnect=mode==="web"?"disconnect":"mcp-disconnect";
    await evaluate("document.getElementById("+JSON.stringify(id)+").value="+JSON.stringify(mode==="web"?web:mixedCase.mcp)+";document.getElementById("+JSON.stringify(connect)+").click()");
    await until(()=>evaluate("!document.getElementById('gha-browser').hidden"),"mixed authenticated catalog");
    await evaluate("document.getElementById('gha-panel').open=true");
    assert.equal(await evaluate("document.getElementById('gha-project').options.length"),2);
    assert.equal(await evaluate("document.getElementById('gha-project').value"),mixedCase.firstProject);
    await evaluate("document.getElementById('gha-refresh').click()");
    await until(()=>evaluate("document.getElementById('gha-runs').textContent.includes('gha-run:920:1')&&!document.getElementById('gha-refresh').disabled"),"mixed first scope");
    const prefix=mode==="web"?"center-":"mcp-center-",centerId=mode==="web"?"project-center":"mcp-project-center";
    assert.equal(await evaluate("document.getElementById("+JSON.stringify(centerId)+").hidden"),false);
    await evaluate("document.getElementById("+JSON.stringify(centerId)+").open=true");
    await select(prefix+"provider","github-actions");
    assert.equal(await evaluate("document.getElementById("+JSON.stringify(prefix+"refresh")+").disabled"),true);
    assert.equal(await evaluate("document.getElementById("+JSON.stringify(prefix+"rows")+").children.length"),2);
    assert.equal(await evaluate("window.bridgeOpenGithubScope('forbidden-project','forbidden-connection')"),false);
    await evaluate("(()=>{const n=document.getElementById("+JSON.stringify(prefix+"search")+");n.value="+JSON.stringify(mixedCase.secondProject)+";n.dispatchEvent(new Event('input',{bubbles:true}));})()");
    assert.equal(await evaluate("document.getElementById("+JSON.stringify(prefix+"rows")+").children.length"),1);
    await evaluate("document.getElementById("+JSON.stringify(prefix+"rows")+").querySelector('button').click()");
    assert.equal(await evaluate("document.getElementById('gha-project').value"),mixedCase.secondProject);
    assert.equal(await evaluate("document.getElementById('gha-runs').children.length"),0);
    await evaluate("document.getElementById('gha-refresh').click()");
    await until(()=>evaluate("document.getElementById('gha-runs').textContent.includes('gha-run:921:1')&&!document.getElementById('gha-refresh').disabled"),"mixed second scope");
    assert.ok(await evaluate("!document.getElementById('gha-runs').textContent.includes('gha-run:920:1')"));
    assert.ok(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"));
    await evaluate("document.getElementById("+JSON.stringify(disconnect)+").click()");
    assert.ok(await evaluate("document.getElementById('gha-browser').hidden&&document.getElementById('gha-runs').children.length===0"));
    assert.equal(await evaluate("document.getElementById("+JSON.stringify(centerId)+").hidden&&document.getElementById("+JSON.stringify(prefix+"rows")+").children.length===0"),true);
    assert.ok(await evaluate("!Object.values(localStorage).concat(Object.values(sessionStorage)).some(v=>v.includes('fixture-mixed')||v.includes('fixture-mcp-only')||v.includes('fixture-web-access-only'))"));
   }
   assert.deepEqual(errors,[]);
   return;
  }
  if(managedPages){
   const choose=async(id,value)=>evaluate("(()=>{const n=document.getElementById("+JSON.stringify(id)+");n.value="+JSON.stringify(value)+";n.dispatchEvent(new Event('change',{bubbles:true}));return n.value;})()");
   await call("Emulation.setDeviceMetricsOverride",{width:360,height:800,deviceScaleFactor:1,mobile:true});
   await call("Page.navigate",{url:origin+"/__setup-test"});
   await until(()=>evaluate("document.readyState==='complete' && !!document.querySelector('[data-field=name]')"),"hosted setup");
   await choose("ui-language","ru");await choose("ui-theme","light");
   assert.equal(await evaluate("document.querySelector('.panel h2').textContent"),"Первоначальная настройка");
   assert.equal(await evaluate("document.querySelector('#setup-projects label span').textContent"),"Название проекта");
   assert.equal(await evaluate("document.getElementById('setup-step-access').open && !document.getElementById('setup-step-projects').open && !document.getElementById('setup-step-credentials').open"),true);
   await evaluate("document.getElementById('setup-admin').value='fixture-access-key';document.querySelector('#setup-step-access .step-next').click()");
   assert.equal(await evaluate("!document.getElementById('setup-step-access').open && document.getElementById('setup-step-projects').open"),true);
   await evaluate("document.getElementById('setup-circle').value='fixture-circle-token';document.querySelector('#setup-step-projects .step-next').click()");
   assert.equal(await evaluate("document.getElementById('setup-step-credentials').open && !document.getElementById('setup-step-projects').open"),true);
   await evaluate("document.querySelector('#setup-step-credentials .step-prev').click();document.querySelector('#setup-step-access summary').click()");
   assert.equal(await evaluate("document.getElementById('setup-admin').value"),"fixture-access-key");
   assert.equal(await evaluate("document.getElementById('setup-circle').value"),"fixture-circle-token");
   assert.equal(await evaluate("document.getElementById('setup-step-access').open && document.getElementById('setup-step-projects').open"),true);
   assert.equal(await evaluate("getComputedStyle(document.getElementById('setup-step-access')).getPropertyValue('--step-accent').trim()"),"#a74d08");
   for(const cls of ['.step-next','.step-prev']){
    assert.equal(await evaluate("getComputedStyle(document.querySelector("+JSON.stringify(cls)+")).backgroundColor"),"rgb(233, 198, 108)");
    assert.equal(await evaluate("getComputedStyle(document.querySelector("+JSON.stringify(cls)+")).color"),"rgb(91, 65, 27)");
   }
   assert.equal(await evaluate("getComputedStyle(document.body).color"),"rgb(89, 70, 43)");
   await choose("ui-theme","dark");
   assert.equal(await evaluate("getComputedStyle(document.getElementById('setup-step-access')).getPropertyValue('--step-accent').trim()"),"#c4a7ff");
   assert.equal(await evaluate("getComputedStyle(document.querySelector('.step-next')).backgroundColor"),"rgb(40, 34, 58)");
   assert.equal(await evaluate("getComputedStyle(document.body).color"),"rgb(232, 234, 240)");
   await choose("ui-theme","light");
   await evaluate("document.querySelector('[data-field=name]').value='Keep this name';document.getElementById('setup-add').click()");
   assert.equal(await evaluate("document.querySelectorAll('#setup-projects fieldset').length"),2);
   const managedGroup=async(container,n,name)=>{
    const tree=await call("DOM.getDocument",{depth:0}),node=await call("DOM.querySelector",{nodeId:tree.root.nodeId,selector:"#"+container+" fieldset:nth-child("+n+")"});
    assert.ok(node.nodeId);
    const ax=await call("Accessibility.getPartialAXTree",{nodeId:node.nodeId,fetchRelatives:false});
    assert.ok(ax.nodes.some(x=>x.role?.value==="group"&&x.name?.value===name),"Managed project group accessible name "+container);
   };
   await managedGroup("setup-projects",2,"Проект № 2");
   assert.equal(await evaluate("document.activeElement===document.querySelector('#setup-projects fieldset:nth-child(2) input')"),true);
   await choose("ui-language","en");
   await managedGroup("setup-projects",2,"Project number 2");
   await evaluate("document.querySelector('#setup-projects fieldset:nth-child(2) button').click()");
   assert.equal(await evaluate("document.querySelectorAll('#setup-projects fieldset').length===1&&document.activeElement===document.getElementById('setup-add')"),true);
   await evaluate("document.getElementById('setup-add').click()");
   assert.equal(await evaluate("document.activeElement===document.querySelector('#setup-projects fieldset:nth-child(2) input')"),true);
   assert.equal(await evaluate("document.querySelector('[data-field=name]').value"),"Keep this name");
   assert.equal(await evaluate("document.querySelector('#setup-projects label span').textContent"),"Project name");
   await choose("ui-language","ru");
   assert.ok(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"));
   await evaluate("document.querySelector('#setup-step-projects .discovery-panel').open=true;window.fetch=async(_url,init)=>Response.json({organizations:[{id:'org',name:'Example',slug:''}],projects:JSON.parse(init.body).orgId?[{id:'verified',name:'Verified build',circleProject:'gh/Example/build',repository:'https://github.com/Example/build'},{id:'unresolved',name:'Unresolved',circleProject:'',repository:''}]:[],complete:true});document.getElementById('setup-discover-find').click()");
   await until(()=>evaluate("document.querySelectorAll('#setup-discover-results input').length===2 && !document.getElementById('setup-discover-find').disabled"),"discovery results");
   assert.equal(await evaluate("document.querySelector('#setup-discover-results input[data-project=verified]').disabled"),false);
   assert.equal(await evaluate("document.querySelector('#setup-discover-results input[data-project=unresolved]').disabled"),true);
   assert.equal(await evaluate("document.getElementById('setup-discover-append').disabled"),true);
   await evaluate("document.querySelector('#setup-discover-results label span').click()");
   assert.equal(await evaluate("document.querySelector('#setup-discover-results input[data-project=verified]').checked"),true);
   assert.equal(await evaluate("document.getElementById('setup-discover-append').disabled"),false);
   await evaluate("document.getElementById('setup-discover-append').click()");
   assert.equal(await evaluate("[...document.querySelectorAll('#setup-projects [data-field=circleProject]')].some(x=>x.value==='gh/Example/build')"),true);
   await managedGroup("setup-projects",2,"Проект № 2");
   assert.equal(await evaluate("document.activeElement===document.querySelector('#setup-projects fieldset:nth-child(2) input')"),true);
   assert.equal(await evaluate("document.getElementById('setup-complete').disabled"),true);
   await evaluate("document.getElementById('setup-step-credentials').open=true;document.getElementById('setup-ack').click()");
   assert.equal(await evaluate("document.getElementById('setup-complete').disabled"),false);
   await evaluate("window.fetch=async()=>new Response(null,{status:401});document.getElementById('setup-complete').click()");
   await until(()=>evaluate("document.getElementById('setup-status').textContent==='Неверный ключ установки'"),"localized setup error");
   await choose("ui-language","en");assert.equal(await evaluate("document.getElementById('setup-status').textContent"),"Invalid setup key");
   await evaluate("window.fetch=async()=>Response.json({error:'circleci_pagination_invalid',project_number:2,stage:'runs',upstream_status:null},{status:422});document.getElementById('setup-complete').click()");
   await until(()=>evaluate("document.getElementById('setup-status').textContent.includes('Project number 2')"),"specific setup verification issue");
   await choose("ui-language","ru");
   assert.equal(await evaluate("document.getElementById('setup-status').textContent"),"Проект № 2 · Проверка доступа к сборкам: Не удалось проверить пагинацию сборок CircleCI");
   await call("Page.navigate",{url:origin+"/__manage-test"});
   await until(()=>evaluate("document.readyState==='complete' && !!document.getElementById('manage-load')"),"hosted management");
   assert.equal(await evaluate("document.documentElement.lang"),"ru");
   assert.equal(await evaluate("document.documentElement.dataset.theme"),"light");
   await evaluate("window.fetch=async()=>Response.json({revision:'fixture',projects:[{id:'one',name:'Test',repository:'https://github.com/example/app',circleProject:'gh/example/app'}]});document.getElementById('manage-load').click()");
   await until(()=>evaluate("!document.getElementById('manage-edit').hidden"),"localized management load");
   assert.equal(await evaluate("document.getElementById('manage-status').textContent"),"Настройки загружены");
   assert.equal(await evaluate("document.querySelector('#manage-projects label span').textContent"),"Название проекта");
   await choose("ui-language","en");assert.equal(await evaluate("document.getElementById('manage-status').textContent"),"Loaded");
   assert.equal(await evaluate("document.querySelector('#manage-projects input').value"),"Test");
   await managedGroup("manage-projects",1,"Project number 1");
   await evaluate("document.getElementById('manage-add').click()");
   await managedGroup("manage-projects",2,"Project number 2");
   assert.equal(await evaluate("document.activeElement===document.querySelector('#manage-projects fieldset:nth-child(2) input')"),true);
   await evaluate("document.getElementById('manage-add').click();document.querySelector('#manage-projects fieldset:nth-child(2) button').click()");
   await managedGroup("manage-projects",2,"Project number 2");
   assert.equal(await evaluate("document.activeElement===document.querySelector('#manage-projects fieldset:nth-child(2) button')"),true);
   await evaluate("document.querySelector('#manage-projects fieldset:nth-child(2) button').click()");
   assert.equal(await evaluate("document.activeElement===document.getElementById('manage-add')&&document.querySelector('#manage-projects input').value==='Test'"),true);
   console.log(JSON.stringify({edition,e8_managed_project_groups:true,localized_accessible_names:true,manual_add_focus:true,remove_focus:true,discovery_focus:true,android_device_verified:false}));
   assert.ok(await evaluate("localStorage.length===2 && sessionStorage.length===0"));
   assert.deepEqual(errors,[]);
   console.log(JSON.stringify({edition,hosted_setup_localization:true,hosted_manage_localization:true,dynamic_input_preserved:true,language_persistence:true,theme_persistence:true,fixture_only:true}));

   if(secure){
    await call("Page.navigate",{url:origin+"/"});
    await until(()=>evaluate("document.readyState==='complete' && !!document.getElementById('remember-device') && !document.getElementById('remember-device-panel').hidden"),"secure browser settings");
    await choose("ui-language","en");await choose("ui-theme","dark");
    const btn=async id=>evaluate("(()=>{const n=document.getElementById("+JSON.stringify(id)+");if(n.disabled)return false;n.click();return true;})()");
    const set=async(id,value)=>evaluate("document.getElementById("+JSON.stringify(id)+").value="+JSON.stringify(value));
    await set("token",managedWeb);assert.equal(await btn("connect"),true);
    await until(()=>evaluate("!document.getElementById('runs-panel').hidden"),"direct browser login");
    await until(()=>evaluate("!document.getElementById('refresh').disabled"),"initial reads");
    await choose("project","project-2");
    await until(()=>evaluate("!document.getElementById('refresh').disabled"),"select second project");
    await evaluate("document.querySelector('#connection-file-panel details').open=true;window.fixtureDownloads=[];URL.createObjectURL=b=>{window.fixtureDownloads.push(b.text());return 'blob:fixture';};URL.revokeObjectURL=()=>{};HTMLAnchorElement.prototype.click=function(){}");
    assert.ok(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"Opened saved connection panel overflows");
    assert.equal(await btn("connection-file-export"),true);
    await until(()=>evaluate("window.fixtureDownloads.length===1"),"configuration export");
    const exported=JSON.parse(await evaluate("window.fixtureDownloads[0]"));
    assert.deepEqual(Object.keys(exported).sort(),["version","kind","origin","mode","language","theme","project_id","connection_id"].sort());
    assert.equal(exported.origin,origin);assert.equal(exported.project_id,"project-2");
    const pass="fixture strong access password";
    await set("connection-file-password",pass);assert.equal(await btn("connection-access-export"),true);
    await until(()=>evaluate("window.fixtureDownloads.length===2"),"encrypted access export");
    const accessRaw=await evaluate("window.fixtureDownloads[1]");assert.ok(!accessRaw.includes(managedWeb)&&!accessRaw.includes(pass));
    assert.equal(await btn("disconnect"),true);
    const loadFile=async raw=>evaluate("(()=>{const d=new DataTransfer();d.items.add(new File(["+JSON.stringify(raw)+"],'fixture.json',{type:'application/json'}));document.getElementById('connection-file-input').files=d.files;return true;})()");
    await loadFile(accessRaw);await set("connection-file-password","incorrect password");
    assert.equal(await btn("connection-access-import"),true);
    await until(()=>evaluate("document.getElementById('connection-file-status').textContent==='Wrong password or damaged access file.'"),"wrong file password");
    assert.ok(await evaluate("document.getElementById('runs-panel').hidden"));
    await loadFile(accessRaw);await set("connection-file-password",pass);
    assert.equal(await btn("connection-access-import"),true);
    await until(()=>evaluate("!document.getElementById('runs-panel').hidden && document.getElementById('project').value==='project-2'"),"restore encrypted file and scope");
    await until(()=>evaluate("!document.getElementById('refresh').disabled"),"restored reads");
    assert.equal(await btn("remember-device"),true);
    await until(()=>evaluate("document.getElementById('remember-status').textContent==='Device remembered for 7 days.'"),"remember device");
    const cookies=await call("Network.getCookies",{urls:[origin]});
    assert.ok(cookies.cookies.some(c=>c.name==="__Host-znect-web-session"&&c.httpOnly&&c.secure&&c.sameSite==="Strict"));
    assert.ok(await evaluate("!document.cookie.includes('znect-web-session') && localStorage.length===2 && sessionStorage.length===0"));
    await call("Page.reload");
    await until(()=>evaluate("document.readyState==='complete' && !document.getElementById('runs-panel')?.hidden && document.getElementById('remember-status')?.textContent==='Remembered device access restored.'"),"restore browser cookie after reload");
    assert.equal(await evaluate("document.getElementById('token').value"),"");
    assert.equal(await btn("forget-device"),true);
    await until(()=>evaluate("document.getElementById('remember-status').textContent==='Remembered access revoked.'"),"revoke browser cookie");
    assert.ok(await evaluate("document.getElementById('runs-panel').hidden"));
    assert.ok(!(await call("Network.getCookies",{urls:[origin]})).cookies.some(c=>c.name==="__Host-znect-web-session"));
    if(edition==="combined"&&managedMcp){
     await call("Page.navigate",{url:origin+"/connect/mcp"});
     await until(()=>evaluate("document.readyState==='complete' && !!document.getElementById('mcp-connect')"),"secure MCP console");
     await set("mcp-token",managedMcp);assert.equal(await btn("mcp-connect"),true);
     await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden"),"direct browser MCP access");
     await until(()=>evaluate("!document.getElementById('mcp-connect').disabled"),"MCP initial reads");
     assert.equal(await btn("remember-device"),true);
     await until(()=>evaluate("document.getElementById('remember-status').textContent==='Device remembered for 7 days.'"),"remember MCP");
     await call("Page.reload");
     await until(()=>evaluate("document.readyState==='complete' && !document.getElementById('mcp-runs-panel')?.hidden && document.getElementById('remember-status')?.textContent==='Remembered device access restored.'"),"restore MCP after reload");
     assert.equal(await btn("forget-device"),true);
     await until(()=>evaluate("document.getElementById('remember-status').textContent==='Remembered access revoked.'"),"revoke MCP");
    }
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({edition,https_chromium:true,config_export:true,encrypted_file_round_trip:true,wrong_password_denied:true,remember_reload_revoke:true,mcp_remember_reload:edition==="combined",android_device_verified:false,external_network:false}));
   }
   return;
  }
  await call("Page.navigate",{url:origin+"/"});
  await until(()=>evaluate("document.readyState==='complete' && !!document.getElementById('connect')"),"dashboard");
  const select=async(id,value)=>evaluate("(()=>{const n=document.getElementById("+JSON.stringify(id)+");n.value="+JSON.stringify(value)+";n.dispatchEvent(new Event('change',{bubbles:true}));return n.value;})()");
  const click=async selector=>evaluate("(()=>{const n=document.querySelector("+JSON.stringify(selector)+");if(!n||n.disabled)return false;n.click();return true;})()",true);
  const widths=[320,360,412,560,1280];
  const layouts=[];
  const connectedLayouts=[];
  // Measure actual computed colors in Chromium, not just declared palette tokens.
  // Target normal text on known surfaces and the visible token field boundary.
  async function checkComputedContrast(selectors,label,tokenId){
   const samples=await evaluate("("+function(selectors,tokenId){
    function rgba(value){
     const m=/^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(value);
     if(!m)throw Error("Unsupported computed color");
     return [Number(m[1]),Number(m[2]),Number(m[3]),m[4]===undefined?1:Number(m[4])];
    }
    function over(a,b){
     const alpha=a[3]+b[3]*(1-a[3]);
     return alpha===0?[0,0,0,0]:[...a.slice(0,3).map((v,i)=>(v*a[3]+b[i]*b[3]*(1-a[3]))/alpha),alpha];
    }
    function background(n){
     let top=[0,0,0,0];
     for(;n;n=n.parentElement){top=over(top,rgba(getComputedStyle(n).backgroundColor));if(top[3]>=1-1e-10)return [...top.slice(0,3),1];}
     throw Error("No opaque surface");
    }
    function luminance(c){const v=c.slice(0,3).map(x=>{x/=255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;});return v[0]*0.2126+v[1]*0.7152+v[2]*0.0722;}
    function ratio(a,b){if(a[3]!==1||b[3]!==1)throw Error("Unexpected translucent sample");const x=luminance(a),y=luminance(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);}
    const out=[];let active="initial";
    try{
    for(const selector of selectors){
     active=selector;
     const nodes=Array.from(document.querySelectorAll(selector)).filter(n=>n.getClientRects().length&&!n.closest("[hidden]")&&!n.matches(":disabled")&&getComputedStyle(n).visibility==="visible");
     for(const n of nodes){
      const style=getComputedStyle(n);
      const bg=background(n);out.push({selector,kind:"text",ratio:ratio(over(rgba(style.color),bg),bg),minimum:4.5});
     }
    }
    if(tokenId){
     active="token-boundary";
     const n=document.getElementById(tokenId);
     if(!n||!n.getClientRects().length||n.disabled)throw Error("Token boundary unavailable");
     const s=getComputedStyle(n);
     const bg=background(n.parentElement);out.push({selector:"#"+tokenId,kind:"boundary",ratio:ratio(over(rgba(s.borderTopColor),bg),bg),minimum:3});
    }
    return {samples:out};
    }catch(error){return {error:["Unsupported computed color","No opaque surface","Unexpected translucent sample","Token boundary unavailable"].includes(error.message)?error.message:"Unexpected browser sampling error",selector:active};}
   }.toString()+")("+JSON.stringify(selectors)+","+JSON.stringify(tokenId)+")");
   assert.ok(!samples.error,"Contrast sample "+label+" "+samples.selector+": "+samples.error);
   const values=samples.samples;
   assert.ok(values.length>=3,"Computed contrast coverage "+label);
   for(const s of values)assert.ok(s.ratio>=s.minimum,"Computed "+s.kind+" contrast "+label+" "+s.selector+": "+s.ratio.toFixed(3)+" < "+s.minimum);
   return values.length;
  }
  let computedContrastSamples=0;

  // Author frames are decorative backgrounds/inner shadows, never hit-test overlays.
  async function checkAuthorFrame(theme,width,label){
   if(!["angelus","daimon","necromantis"].includes(theme))return;
   const frames=await evaluate("Array.from(document.querySelectorAll('.panel')).filter(n=>n.getClientRects().length&&!n.closest('[hidden]')).map(n=>{const s=getComputedStyle(n),r=n.getBoundingClientRect();return {size:parseFloat(s.backgroundSize),padding:Math.min(...[s.paddingTop,s.paddingRight,s.paddingBottom,s.paddingLeft].map(parseFloat)),shadow:s.boxShadow,radius:s.borderTopLeftRadius,background:s.backgroundImage,width:r.width};})");
   assert.ok(frames.length>0,"Visible author frames "+label);
   for(const f of frames){
    assert.equal((f.background.match(/data:image\/svg\+xml/g)||[]).length,4,"Four original corners "+label);
    assert.ok(f.shadow.includes("inset")&&f.shadow.includes("3px"),"Continuous frame "+label);
    assert.equal(f.radius,{angelus:"16px",daimon:"5px",necromantis:"9px"}[theme],"Distinct silhouette "+label);
    assert.equal(f.size,width<=360?20:width>=960?28:24,"Adaptive corner scale "+label);
    assert.ok(f.padding>=f.size&&f.width>=2*f.padding,"Ornament outside content "+label);
   }
  }


  async function checkConnectedLayout(mode){
   const ids=mode==="web"?["project-center","runs-panel","details-panel","job-panel","export-panel"]:["mcp-project-center","mcp-runs-panel","mcp-details-panel","mcp-comparison","mcp-analysis"];
   for(const width of widths){
    await call("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width<600});
    for(const language of ["en","ru"]){
     await select("ui-language",language);
     for(const theme of ["light","dark","angelus","daimon","necromantis","auto"]){
      await select("ui-theme",theme);
      const state=await evaluate("(()=>{const ids="+JSON.stringify(ids)+";const rect=n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,height:r.height,top:r.top,bottom:r.bottom};};const nav=document.querySelector('.workspace-nav'),panels=ids.map(id=>document.getElementById(id)).filter(n=>n&&!n.closest('[hidden]')&&n.getClientRects().length);const links=Array.from(nav.querySelectorAll('a')).filter(n=>getComputedStyle(n).display!=='none');return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,nav:rect(nav),direction:getComputedStyle(nav).flexDirection,panels:panels.map(n=>({id:n.id,...rect(n)})),links:links.map(n=>({id:n.dataset.workspaceLink,...rect(n)}))};})()");
      const label=mode+" "+width+" "+language+" "+theme;
      assert.ok(state.panels.length>=4,"Visible connected panels "+label);
      assert.ok(state.scroll<=state.width+1,"Connected horizontal overflow "+label);
      assert.ok(state.links.length>=4,"Connected navigation links "+label);
      for(const link of state.links)assert.ok(link.height>=43.9&&link.left>=-1&&link.right<=state.width+1,"Navigation touch target/bounds "+label+" "+link.id);
      for(const panel of state.panels)assert.ok(panel.left>=-1&&panel.right<=state.width+1&&panel.width>0,"Panel bounds "+label+" "+panel.id);
      if(width>=1280){
       assert.equal(state.direction,"column","Desktop sidebar direction "+label);
       for(const panel of state.panels)assert.ok(state.nav.right<=panel.left+1,"Desktop sidebar overlaps content "+label+" "+panel.id);
      }else assert.equal(state.direction,"row","Mobile nav direction "+label);
      await checkAuthorFrame(theme,width,label);
      computedContrastSamples+=await checkComputedContrast([".workspace-nav a",mode==="web"?"#runs .meta":"#mcp-runs .meta",mode==="web"?"#export-preview":"#mcp-output"],label,null);
      connectedLayouts.push({mode,width,language,theme});
     }
    }
   }
   await call("Emulation.setDeviceMetricsOverride",{width:360,height:800,deviceScaleFactor:1,mobile:true});
   await select("ui-language","en");await select("ui-theme","dark");
  }

  for(const width of widths){
   await call("Emulation.setDeviceMetricsOverride",{width,height:900,deviceScaleFactor:1,mobile:width<600});
   for(const language of ["en","ru"]){
    await select("ui-language",language);
    for(const theme of ["light","dark","angelus","daimon","necromantis","auto"]){
     await select("ui-theme",theme);
     const state=await evaluate("({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,lang:document.documentElement.lang,theme:document.documentElement.dataset.theme,button:document.getElementById('connect').getBoundingClientRect().height,token:document.getElementById('token').type})");
     assert.equal(state.lang,language);
     assert.ok(theme==="auto"?["light","dark"].includes(state.theme):state.theme===theme);
     assert.equal(state.token,"password");assert.ok(state.button>=43.9,"Minimum touch target at "+width+" "+language+" "+theme);
     if(theme!=="auto"){
      const palette=await evaluate("({button:getComputedStyle(document.getElementById('connect')).backgroundColor,secondary:getComputedStyle(document.getElementById('disconnect')).backgroundColor,body:getComputedStyle(document.body).color,tab:getComputedStyle(document.querySelector('.mode-tab[aria-current=page]')).borderTopColor,ornament:getComputedStyle(document.querySelector('.panel')).backgroundImage})");
      const expected={light:["rgb(233, 198, 108)","rgb(255, 250, 240)","rgb(89, 70, 43)","rgb(140, 92, 0)"],dark:["rgb(41, 56, 76)","rgb(41, 56, 76)","rgb(232, 234, 240)","rgb(78, 149, 241)"],angelus:["rgb(128, 87, 17)","rgb(233, 238, 244)","rgb(48, 42, 33)","rgb(128, 87, 17)"],daimon:["rgb(128, 29, 48)","rgb(41, 13, 21)","rgb(255, 240, 232)","rgb(242, 140, 145)"],necromantis:["rgb(65, 106, 50)","rgb(22, 66, 50)","rgb(237, 242, 226)","rgb(163, 218, 121)"]}[theme];
      assert.deepEqual([palette.button,palette.secondary,palette.body,palette.tab],expected,"Computed palette "+theme);
      if(["angelus","daimon","necromantis"].includes(theme))assert.equal((palette.ornament.match(/data:image\/svg\+xml/g)||[]).length,4,"Original decorative corners "+theme);
     }
     await checkAuthorFrame(theme,width,"initial "+width+" "+language+" "+theme);
     assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-workspace-link=projects]')).display"),"none");
     assert.ok(state.scroll<=state.width+1,"Horizontal overflow at "+width+" "+language+" "+theme);
     computedContrastSamples+=await checkComputedContrast(["h1","#connect","#token",".mode-tab[aria-current=page]",".ui-preferences label"],"initial "+width+" "+language+" "+theme,"token");
     layouts.push(width);
    }
   }
  }
  await call("Emulation.setDeviceMetricsOverride",{width:360,height:800,deviceScaleFactor:1,mobile:true});
  await select("ui-language","en");await select("ui-theme","necromantis");
  await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"},{name:"forced-colors",value:"active"}]});
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.panel')).backgroundImage"),"none");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.panel')).boxShadow"),"none");
  assert.equal(await evaluate("getComputedStyle(document.getElementById('connect')).transitionDuration"),"0s");
  await call("Emulation.setEmulatedMedia",{features:[]});
  await select("ui-theme","dark");
  assert.equal(await evaluate("document.getElementById('workspace-scope-list').hidden&&!document.getElementById('workspace-scope-empty').hidden"),true);
  await evaluate("document.getElementById('token').value="+JSON.stringify(web));
  assert.equal(await click("#connect"),true);
  await until(()=>evaluate("!document.getElementById('runs-panel').hidden && !document.getElementById('refresh').disabled && !!document.querySelector('#runs button')"),"authenticated runs");
  async function keyboardNav(kind,id,details){
   const expr="document.querySelector('.workspace-nav [data-workspace-link="+JSON.stringify(kind)+"]')";
   assert.equal(await evaluate("(()=>{const n="+expr+";if(!n||getComputedStyle(n).display==='none')return false;n.focus();return document.activeElement===n&&n.getBoundingClientRect().height>=43.9;})()"),true);
   await call("Input.dispatchKeyEvent",{type:"rawKeyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
   await call("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
   const target="document.getElementById("+JSON.stringify(id)+")",focus=details?target+".querySelector('summary')":target;
   await until(()=>evaluate("document.activeElement==="+focus+(details?"&&"+target+".open":"")),"keyboard workspace "+kind);
   assert.equal(await evaluate("(()=>{const n="+focus+",s=getComputedStyle(n);return s.outlineStyle==='solid'&&parseFloat(s.outlineWidth)>=2;})()"),true);
  }
  await keyboardNav("projects","project-center",true);
  assert.equal(await evaluate("document.getElementById('project').options.length"),projectCount);
  assert.equal(await evaluate("document.getElementById('project').value"),firstProject);
  assert.equal(await evaluate("document.getElementById('workspace-scope-list').textContent"),await evaluate("'CircleCI · '+document.getElementById('project').selectedOptions[0].textContent+' · '+document.getElementById('connection').value"));
  assert.equal(await click("#runs button"),true);
  await until(()=>evaluate("!!document.querySelector('#details .job button')"),"run/job details");
  assert.equal(await click("#details .job button"),true);
  await until(()=>evaluate("!document.getElementById('job-panel').hidden && !document.getElementById('job-read-log').disabled"),"job log controls");
  await select("ui-language","ru");
  assert.ok(await evaluate("document.getElementById('message').textContent.includes('Детали сборки')"));
  assert.ok(await evaluate("document.querySelector('#runs .meta').textContent.startsWith('Сборка ')"));
  assert.ok(await evaluate("document.querySelector('#details .meta').textContent.startsWith('Сборка ')"));
  assert.ok(await evaluate("document.getElementById('job-step').options[0].textContent.includes('Ошибка')"));
  await select("ui-language","en");
  assert.ok(await evaluate("document.querySelector('#runs .meta').textContent.startsWith('Run ')"));
  assert.ok(await evaluate("document.getElementById('job-step').options[0].textContent.includes('Failed step')"));
  assert.equal(await click("#job-read-log"),true);
  await until(()=>evaluate("document.getElementById('job-output').textContent.includes('REPOSITORY_HTTP_404')"),"log rendering");
  assert.equal(await evaluate("document.getElementById('job-output').querySelectorAll('script,img').length"),0);
  assert.equal(await evaluate("Boolean(window.fixtureExecuted)"),false);
  await verifyOutputSearch("job-output","REPOSITORY_HTTP_404");
  // Actual compact API -> decoded structured diagnostics -> exact reviewed JSON.
  assert.equal(await evaluate("document.getElementById('analysis-delta').disabled"),true);
  assert.equal(await click("#analysis-compact"),true);
  await until(()=>evaluate("!document.getElementById('export-panel').hidden&&!document.getElementById('analysis-compact').disabled"),"compact diagnostic preview");
  const fullReport=await evaluate("JSON.parse(document.getElementById('export-preview').textContent)");
  assert.equal(fullReport.report_format,"compact-v1");assert.equal(fullReport.delivery,"full");
  assert.match(fullReport.checkpoint,/^v1\.[a-f0-9]{64}\.[a-f0-9]{64}\.[a-f0-9]{64}$/);
  assert.equal(await evaluate("document.getElementById('export-meta').textContent.includes('Report size')"),true);
  assert.equal(await evaluate("document.getElementById('export-checkpoint').hidden"),false);
  assert.equal(await evaluate("document.getElementById('analysis-delta').disabled"),false);
  assert.equal(await click("#analysis-delta"),true);
  await until(()=>evaluate("!document.getElementById('export-panel').hidden&&!document.getElementById('analysis-delta').disabled"),"delta diagnostic preview");
  const deltaReport=await evaluate("JSON.parse(document.getElementById('export-preview').textContent)");
  assert.equal(deltaReport.delivery,"delta");assert.equal(deltaReport.run.id,fullReport.run.id);
  assert.ok(Array.isArray(deltaReport.unchanged_sections));
  assert.equal(await evaluate("document.getElementById('export-checkpoint').textContent.includes('Previous checkpoint')"),true);
  await checkConnectedLayout("web");
  await click("#export-cancel");
  assert.equal(await evaluate("document.getElementById('export-panel').hidden&&document.getElementById('export-preview').textContent===''"),true);
  async function verifyArtifactPaging(prefix){
   if(!setArtifactPagingFixture)return;
   setArtifactPagingFixture(true);
   const id=prefix==="job"?"job":"mcp-job",filterPrefix=prefix==="job"?"job":"mcp",lookup=x=>"document.getElementById("+JSON.stringify(filterPrefix+"-artifact-"+x)+")";
   const status="document.getElementById("+JSON.stringify(id+"-status")+")";
   try{
    await click("#"+id+"-artifacts");
    await until(()=>evaluate("!"+lookup("pagination")+".hidden&&!"+lookup("next")+".disabled"),"first artifact page "+prefix);
    assert.ok(await evaluate(lookup("page")+".textContent.includes('1/4')&&"+lookup("page")+".textContent.includes('121')"));
    assert.equal(await evaluate("document.getElementById("+JSON.stringify(id+"-artifact")+").options.length"),40);
    assert.equal(await evaluate(lookup("prev")+".disabled"),true);
    for(let page=2;page<=4;page++){
     assert.equal(await click("#"+filterPrefix+"-artifact-next"),true);
     await until(()=>evaluate(lookup("page")+".textContent.includes('"+page+"/4')&&!"+lookup("prev")+".disabled"),"artifact page "+page+" "+prefix);
    }
    assert.equal(await evaluate(lookup("next")+".disabled"),true);
    assert.equal(await evaluate("document.getElementById("+JSON.stringify(id+"-artifact")+").options.length"),1);
    assert.ok(await evaluate("document.getElementById("+JSON.stringify(id+"-artifact")+").selectedOptions[0].textContent.includes('reports/catalog-fixture.txt')"));
    await click("#"+filterPrefix+"-artifact-prev");
    await until(()=>evaluate(lookup("page")+".textContent.includes('3/4')&&!"+lookup("next")+".disabled"),"previous artifact page "+prefix);
    setArtifactPagingFixture(false);
    await click("#"+filterPrefix+"-artifact-next");
    await until(()=>evaluate(lookup("pagination")+".hidden&&!document.getElementById("+JSON.stringify(id+"-artifacts")+").disabled"),"changed catalog discarded "+prefix);
    assert.equal(await evaluate("document.getElementById("+JSON.stringify(id+"-artifact")+").options.length"),0);
    assert.ok(await evaluate(status+".textContent.includes('Reload artifacts')||"+status+".textContent.includes('MCP tool failed')"));
    console.log(JSON.stringify({kind:"artifact-catalog-browser",mode:prefix,observed_rows:121,pages:4,reverse_navigation:true,changed_snapshot_discarded:true,external_network:false,android_device_verified:false}));
   }finally{setArtifactPagingFixture(false);}
  }
  function assertComparison(report){assert.equal(report.baseline_run_id,comparisonFixture.baseline);assert.equal(report.current_run_id,comparisonFixture.current);assert.equal(report.scope.project_id,firstProject);assert.equal(report.scope.connection_id,"fixture-ci");assert.equal(report.scope.provider,"circleci");assert.equal(report.resolution_verified,false);assert.equal(report.job_comparison.execution_equivalence_verified,false);assert.equal(report.branch_relation,"same");const repeated=report.findings.find(f=>f.status==="repeated");assert.ok(repeated);assert.ok(repeated.baseline_evidence.length&&repeated.baseline_evidence.every(e=>e.run_id===comparisonFixture.baseline));assert.ok(repeated.current_evidence.length&&repeated.current_evidence.every(e=>e.run_id===comparisonFixture.current));assert.ok(report.job_comparison.pairs.some(p=>p.delta_duration_ms===1000));}
  if(comparisonFixture){
   assert.equal(fullReport.run.id,comparisonFixture.current);
   assert.equal(await select("analysis-baseline",comparisonFixture.baseline),comparisonFixture.baseline);
   assert.equal(await click("#analysis-compare"),true);
   await until(()=>evaluate("!document.getElementById('export-panel').hidden&&!document.getElementById('analysis-compare').disabled"),"Web two-run comparison preview").catch(async error=>{const state=await evaluate("(()=>{const t=document.getElementById('analysis-message').textContent;return {message:['Analysis loaded.','Analysis unavailable or invalid.','Analysis request failed. Retry explicitly.','Loading scoped analysis…'].includes(t)?t:'unclassified',preview:!document.getElementById('export-panel').hidden,busy:document.getElementById('analysis-compare').disabled};})()");throw Error(error.message+" "+JSON.stringify(state));});
   assert.ok(await evaluate("document.querySelector('#analysis-results details')?.textContent.includes('Evidence coordinates')"));
   const webComparison=await evaluate("JSON.parse(document.getElementById('export-preview').textContent)");
   assertComparison(webComparison);await verifyDurationPair("analysis-results",webComparison);
   assert.ok(await evaluate("document.getElementById('analysis-results').textContent.includes('Observed comparison only; resolution is not verified.')"));
   await verifyReviewedDownload("export-save","export-preview");
   assert.equal(await evaluate("document.getElementById('export-panel').hidden&&document.getElementById('export-preview').textContent===''&&document.getElementById('message').textContent.includes('completion is not confirmed')"),true);
   await select("analysis-baseline","");
   assert.equal(await evaluate("document.getElementById('export-panel').hidden&&document.getElementById('export-preview').textContent===''&&document.getElementById('analysis-compare').disabled"),true);
  }

  assert.ok(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"Connected dashboard overflows mobile viewport");
   if(binaryFixture)await verifyBrowserBinary(select,click);
   else if(edition==="combined"){
    assert.equal(await click("#job-artifacts"),true);
    await until(()=>evaluate("!document.getElementById('job-artifact-filter').hidden&&!document.getElementById('job-artifacts').disabled"),"Web artifact inventory without binary capability");
    assert.equal(await evaluate("document.getElementById('job-artifact').options.length"),2);
    await select("job-artifact-format","android");
    assert.equal(await evaluate("document.getElementById('job-artifact').selectedOptions[0].textContent.includes('build/catalog-fixture.apk')&&document.getElementById('job-read-artifact').disabled"),true);
    assert.ok(await evaluate("document.getElementById('job-artifact-meta').textContent.includes('4096 B')&&document.getElementById('job-artifact-meta').textContent.includes('Download not confirmed')"));
    await select("job-artifact-format","text");
    assert.equal(await evaluate("document.getElementById('job-artifact').selectedOptions[0].textContent.includes('reports/catalog-fixture.txt')&&!document.getElementById('job-read-artifact').disabled"),true);
    assert.ok(await evaluate("document.getElementById('job-artifact-meta').textContent.includes('17 B')&&document.getElementById('job-artifact-meta').textContent.includes('Text preview supported')"));
    await verifyArtifactPaging("job");
   }
  await select("project",secondProject);
  await until(()=>evaluate("!document.getElementById('refresh').disabled && document.getElementById('job-panel').hidden"),"scope switch");
  assert.equal(await evaluate("document.getElementById('job-output').textContent"),"");
  await verifyOutputReset("job-output");
  assert.equal(await evaluate("document.getElementById('workspace-scope-list').textContent"),await evaluate("'CircleCI · '+document.getElementById('project').selectedOptions[0].textContent+' · '+document.getElementById('connection').value"));
  assert.equal(await evaluate("document.getElementById('export-panel').hidden&&document.getElementById('export-preview').textContent===''&&document.getElementById('analysis-delta').disabled"),true);
  assert.equal(await evaluate("document.getElementById('job-artifact-filter').hidden&&document.getElementById('job-artifact-search').value===''&&document.getElementById('job-artifact-meta').textContent===''&&document.getElementById('job-artifact-format').value==='all'"),true);
  assert.equal(await click("#disconnect"),true);
  assert.equal(await evaluate("document.getElementById('token').value"),"");
  assert.equal(await evaluate("document.getElementById('workspace-scope-list').hidden&&document.getElementById('workspace-scope-list').textContent===''"),true);
  assert.ok(await evaluate("document.getElementById('runs-panel').hidden && document.getElementById('runs').children.length===0 && localStorage.length===2 && localStorage.getItem('znect-ci-bridge.language')==='en' && localStorage.getItem('znect-ci-bridge.theme')==='dark' && sessionStorage.length===0"));
  assert.deepEqual(errors,[]);
  await select("ui-theme","daimon");
  await call("Page.reload",{ignoreCache:true});
  await until(()=>evaluate("document.readyState==='complete' && document.documentElement.dataset.theme==='daimon'"),"author theme persistence");
  assert.equal(await evaluate("document.getElementById('ui-theme').value"),"daimon");
  await select("ui-theme","dark");
  // Same-origin theme must survive Standard/MCP navigation and reload.
  if(edition==="combined"){
   await call("Page.navigate",{url:origin+"/connect/mcp"});
   await until(()=>evaluate("document.readyState==='complete' && !!document.getElementById('mcp-connect')"),"MCP tab");
   assert.equal(await evaluate("document.getElementById('ui-theme').value"),"dark");
   await evaluate("document.getElementById('mcp-token').value="+JSON.stringify(mcp));
   assert.equal(await click("#mcp-connect"),true);
   await until(()=>evaluate("!document.getElementById('mcp-runs-panel').hidden&&!document.getElementById('mcp-connect').disabled&&!!document.querySelector('#mcp-runs button')"),"MCP authenticated runs");
   assert.equal(await evaluate("document.getElementById('workspace-scope-list').textContent"),await evaluate("'CircleCI · '+document.getElementById('mcp-project').selectedOptions[0].textContent+' · '+document.getElementById('mcp-connection').value"));
   assert.equal(await click("#mcp-runs button"),true);
   await until(()=>evaluate("!document.getElementById('mcp-compact').disabled"),"MCP diagnostic selection");
   assert.equal(await click("#mcp-job-list button"),true);
   await until(()=>evaluate("!document.getElementById('mcp-job-panel').hidden&&!document.getElementById('mcp-job-read-log').disabled"),"MCP job log controls");
   assert.equal(await click("#mcp-job-read-log"),true);
   await until(()=>evaluate("document.getElementById('mcp-job-output').textContent.includes('REPOSITORY_HTTP_404')"),"MCP rendered log");
   await verifyOutputSearch("mcp-job-output","REPOSITORY_HTTP_404");
   assert.equal(await click("#mcp-job-artifacts"),true);
   await until(()=>evaluate("!document.getElementById('mcp-artifact-filter').hidden&&!document.getElementById('mcp-job-artifacts').disabled"),"MCP artifact catalog");
   assert.equal(await evaluate("document.getElementById('mcp-job-artifact').options.length"),2);
   await select("mcp-artifact-format","android");
   assert.equal(await evaluate("document.getElementById('mcp-job-artifact').selectedOptions[0].textContent.includes('build/catalog-fixture.apk')&&document.getElementById('mcp-job-read-artifact').disabled"),true);
   assert.ok(await evaluate("document.getElementById('mcp-artifact-meta').textContent.includes('4096 B')&&document.getElementById('mcp-artifact-meta').textContent.includes('Expiry unknown')&&document.getElementById('mcp-artifact-meta').textContent.includes('fixture-ci')"));
   await select("mcp-artifact-format","text");
   assert.equal(await evaluate("document.getElementById('mcp-job-artifact').selectedOptions[0].textContent.includes('reports/catalog-fixture.txt')&&!document.getElementById('mcp-job-read-artifact').disabled"),true);
   assert.ok(await evaluate("document.getElementById('mcp-artifact-meta').textContent.includes('17 B')&&document.getElementById('mcp-artifact-meta').textContent.includes('Text preview supported')"));
   await evaluate("(()=>{const n=document.getElementById('mcp-artifact-search');n.value='no-such-artifact';n.dispatchEvent(new Event('input',{bubbles:true}));})()");
   assert.equal(await evaluate("document.getElementById('mcp-job-artifact').options.length===0&&document.getElementById('mcp-job-read-artifact').disabled&&document.getElementById('mcp-artifact-meta').textContent===''"),true);
   await verifyArtifactPaging("mcp");
   assert.equal(await click("#mcp-job-close"),true);
   assert.equal(await evaluate("document.getElementById('mcp-artifact-filter').hidden&&document.getElementById('mcp-artifact-search').value===''&&document.getElementById('mcp-artifact-format').value==='all'&&document.getElementById('mcp-artifact-meta').textContent===''"),true);
   await verifyOutputReset("mcp-job-output");
   assert.equal(await evaluate("document.getElementById('mcp-compare').disabled"),true);
   await keyboardNav("projects","mcp-project-center",true);
   await evaluate("(()=>{const n=document.getElementById('mcp-center-search');n.value="+JSON.stringify(firstProject)+";n.dispatchEvent(new Event('input',{bubbles:true}));})()");
   assert.equal(await evaluate("document.getElementById('mcp-center-rows').children.length"),1);
   assert.equal(await click("#mcp-center-refresh"),true);
   await until(()=>evaluate("document.getElementById('mcp-center-message').textContent.includes('Page check finished.')&&!document.getElementById('mcp-center-refresh').disabled"),"MCP bounded history check");
   assert.ok(await evaluate("document.getElementById('mcp-center-rows').textContent.includes('Observed failure')&&document.getElementById('mcp-center-rows').textContent.includes('Observed sample')"));
   await select("mcp-center-status-filter","success");
   assert.equal(await evaluate("document.getElementById('mcp-center-refresh').disabled&&document.getElementById('mcp-center-rows').textContent.includes('No matching connections.')"),true);
   await select("mcp-center-status-filter","failed");
   assert.equal(await evaluate("document.getElementById('mcp-center-refresh').disabled"),false);
   await select("mcp-center-sort","checked");
   assert.equal(await evaluate("document.getElementById('mcp-center-rows').children.length"),1);
   await select("mcp-center-status-filter","all");
   await evaluate("(()=>{const n=document.getElementById('mcp-center-search');n.value='';n.dispatchEvent(new Event('input',{bubbles:true}));})()");
   await select("mcp-center-sort","name");
   await keyboardNav("comparison","mcp-comparison",false);
   assert.equal(await evaluate("document.getElementById('mcp-delta').disabled"),true);
   await click("#mcp-compact");
   await until(()=>evaluate("!document.getElementById('mcp-analysis').hidden&&!document.getElementById('mcp-delta').disabled"),"MCP compact report preview");
   const fullMcp=await evaluate("JSON.parse(document.getElementById('mcp-output').textContent)");
   assert.equal(fullMcp.delivery,"full");assert.equal(fullMcp.report_format,"compact-v1");assert.equal(fullMcp.project.id,firstProject);assert.equal(fullMcp.project.provider,"circleci");
   assert.equal(await evaluate("document.getElementById('mcp-analysis-meta').textContent.includes('Report size')"),true);
   await click("#mcp-delta");
   await until(()=>evaluate("!document.getElementById('mcp-analysis').hidden&&!document.getElementById('mcp-delta').disabled"),"MCP delta report preview");
   const deltaMcp=await evaluate("JSON.parse(document.getElementById('mcp-output').textContent)");
   assert.equal(deltaMcp.delivery,"delta");assert.equal(deltaMcp.run.id,fullMcp.run.id);assert.ok(Array.isArray(deltaMcp.unchanged_sections));
   await verifyReviewedDownload("mcp-save-json","mcp-output");
   await checkConnectedLayout("mcp");
   if(comparisonFixture){
    assert.equal(fullMcp.run.id,comparisonFixture.current);
    assert.equal(await select("mcp-baseline",comparisonFixture.baseline),comparisonFixture.baseline);
    assert.equal(await click("#mcp-compare"),true);
    await until(()=>evaluate("!document.getElementById('mcp-analysis').hidden&&!document.getElementById('mcp-compare').disabled&&document.getElementById('mcp-output').textContent.includes('comparison_version')"),"MCP two-run comparison preview");
    const mcpComparison=await evaluate("JSON.parse(document.getElementById('mcp-output').textContent)");
    assertComparison(mcpComparison);await verifyDurationPair("mcp-analysis-results",mcpComparison);
    await verifyReviewedDownload("mcp-save-json","mcp-output");
    assert.ok(await evaluate("document.querySelector('#mcp-analysis-results details')?.textContent.includes('Evidence coordinates')"));
    await select("mcp-baseline","");
    assert.equal(await evaluate("document.getElementById('mcp-analysis').hidden&&document.getElementById('mcp-output').textContent===''&&document.getElementById('mcp-copy-json').disabled&&document.getElementById('mcp-save-json').disabled&&document.getElementById('mcp-compare').disabled"),true);
   }
   await click("#mcp-analysis-discard");
   assert.equal(await evaluate("document.getElementById('mcp-analysis').hidden&&document.getElementById('mcp-output').textContent===''&&document.getElementById('mcp-copy-json').disabled"),true);
   await select("mcp-project",secondProject);
   await until(()=>evaluate("!document.getElementById('mcp-connect').disabled&&document.getElementById('mcp-details-panel').hidden"),"MCP scope reset");
   assert.equal(await evaluate("document.getElementById('mcp-analysis').hidden&&document.getElementById('mcp-delta').disabled&&document.getElementById('mcp-output').textContent===''"),true);
   await click("#mcp-disconnect");
   assert.equal(await evaluate("document.getElementById('workspace-scope-list').hidden&&document.getElementById('workspace-scope-list').textContent===''"),true);
   assert.equal(await evaluate("document.getElementById('mcp-token').value===''&&localStorage.length===2&&sessionStorage.length===0"),true);
   assert.deepEqual(errors,[]);
   await select("ui-theme","light");
   await call("Page.navigate",{url:origin+"/"});
   await until(()=>evaluate("document.readyState==='complete' && !!document.getElementById('connect')"),"Standard tab");
   assert.equal(await evaluate("document.getElementById('ui-theme').value"),"light");
   await select("ui-theme","dark");
  }
  // Exercise the standalone offline setup UI in the same real Chromium session.
  await call("Page.navigate",{url:origin+"/__wizard-test"});
  await until(()=>evaluate("document.readyState==='complete' && !!document.querySelector('[data-field=id]')"),"setup wizard");
  const sample=i=>({name:"Project "+i,id:"project-"+i,repository:"example/app-"+i,projectSlug:"gh/example/app-"+i,connectionId:"circleci"});
  const fill=async(i,values)=>evaluate("(()=>{const g=document.getElementById('projects').children["+i+"];for(const [k,v] of Object.entries("+JSON.stringify(values)+")){const n=g.querySelector('[data-field='+k+']');if(!n.readOnly){n.value=v;n.dispatchEvent(new Event('input',{bubbles:true}));}}return true;})()");
  await fill(0,sample(1));assert.equal(await click("#add"),true);await fill(1,sample(2));
  assert.equal(await click("#generate"),true);
  const registry=await evaluate("document.getElementById('registry').value");
  await select("wizard-language","ru");
  assert.equal(await evaluate("document.querySelector('#projects fieldset label span').textContent"),"Название проекта");
  assert.equal(await evaluate("document.getElementById('status').textContent"),"Формат корректен; доступ не проверен.");
  assert.equal(await evaluate("document.getElementById('registry').value"),registry);
  await select("wizard-language","en");
  assert.equal(await evaluate("document.getElementById('status').textContent"),"Syntax OK; live access not tested.");
  assert.equal(JSON.parse(registry).projects.length,2);
  assert.ok(await evaluate("document.documentElement.scrollWidth<=document.documentElement.clientWidth+1"),"Wizard overflows mobile viewport");
  const acceptDialog=async(event)=>{try{const m=JSON.parse(String(event.data));if(m.method==="Page.javascriptDialogOpening")await call("Page.handleJavaScriptDialog",{accept:true});}catch{errors.push("dialog_failure");}};
  socket.addEventListener("message",acceptDialog);
  await evaluate("document.getElementById('import-json').value="+JSON.stringify(registry));
  assert.equal(await click("#import"),true);
  assert.equal(await evaluate("document.querySelector('[data-field=id]').readOnly"),true);
  assert.equal(await evaluate("document.getElementById('backup').disabled"),false);
  await fill(0,{name:"Renamed"});
  assert.equal(await click("#add"),true);await fill(2,sample(3));
  assert.equal(await click("#generate"),true);
  const changed=JSON.parse(await evaluate("document.getElementById('registry').value"));
  assert.equal(changed.projects.length,3);assert.equal(changed.projects[0].name,"Renamed");
  assert.equal(changed.projects[1].id,"project-2");
  assert.equal(await click("#projects fieldset:nth-child(2) button"),true);
  assert.equal(await click("#generate"),true);
  const deleted=JSON.parse(await evaluate("document.getElementById('registry').value"));
  assert.deepEqual(deleted.projects.map(p=>p.id),["project-1","project-3"]);
  assert.ok(await evaluate("document.getElementById('changes').value.includes('project-2')"));
  socket.removeEventListener("message",acceptDialog);
  assert.ok(await evaluate("localStorage.length===2 && localStorage.getItem('znect-ci-bridge.language')==='en' && localStorage.getItem('znect-ci-bridge.theme')==='dark' && sessionStorage.length===0"));
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({edition,chromium:true,compact_delta_preview:true,mcp_compact_delta_preview:edition==="combined",two_run_comparison_web:Boolean(comparisonFixture),two_run_comparison_mcp:Boolean(comparisonFixture)&&edition==="combined",keyboard_workspace_navigation:true,minimum_touch_target_px:44,setup_wizard_import_edit_delete:true,layout_cases:layouts.length,connected_layout_cases:connectedLayouts.length,connected_layout_modes:edition==="combined"?2:1,desktop_sidebar_bounds:true,computed_contrast_samples:computedContrastSamples,viewport_widths:widths,language_count:2,theme_count:6,artistic_theme_count:5,registered_projects:projectCount,scoped_log:true,log_text_only:true,local_output_search_copy:true,accessible_search_name:true,workspace_scope_status:true,reduced_motion_and_forced_colors:true,scope_clear:true,token_storage_empty:true,android_device_verified:false,external_provider_verified:false}));
 }finally{
  socket?.close();if(chrome&&!chrome.killed)chrome.kill();
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await delay(150);await rm(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100});
 }
}
