// Shared provider panel, embedded in existing public and private Web/MCP pages.
import {localizeStaticMarkup} from "./ui-preferences";
import {REVIEWED_JSON_SAVE_HELPER} from "./report-export";
import {GITHUB_ACTIONS_TOKEN_MAX,GITHUB_ACTIONS_TOKEN_PATTERN} from "./github-actions-config.mjs";
// No provider key or Bridge capability is persisted in browser storage.
export function githubActionsPanel(mode:"web"|"mcp",saved:boolean,binary=false,privateMode=false):string{
 return '<details id="gha-panel" class="panel" data-mode="'+mode+'" data-saved="'+String(saved)+'" data-binary="'+String(binary&&mode==="web")+'" data-private="'+String(privateMode)+'"><summary>GitHub Actions</summary><div id="gha-public-controls"'+(privateMode?' hidden':'')+'><p>Connect an independent GitHub Actions repository. CircleCI keys are not used here.</p><details id="gha-create-panel"><summary>Create GitHub Actions connection</summary><label for="gha-repository">Repository (owner/repo)</label><input id="gha-repository" autocomplete="off" spellcheck="false"><label for="gha-repository-id">Numeric GitHub repository ID</label><input id="gha-repository-id" inputmode="numeric" autocomplete="off" spellcheck="false"><label for="gha-pat">GitHub Actions read token</label><input id="gha-pat" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><p>Use a fine-grained token restricted to this repository with Actions read access. Never enter a Worker secret.</p>'+(saved?'<p><label class="token-ack"><input id="gha-retain" type="checkbox" autocomplete="off"><span>I agree to keep this GitHub token encrypted on this server until I delete the connection.</span></label></p>':'')+'<button id="gha-create" type="button">Create GitHub connection</button></details><label for="gha-key">GitHub Bridge key for this mode</label><input id="gha-key" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" translate="no"><div class="actions"><button id="gha-connect" type="button">Connect</button><button id="gha-copy" type="button">Copy key</button><button id="gha-disconnect" type="button">Disconnect</button><button id="gha-revoke" type="button">Revoke GitHub connection</button></div><p id="gha-retention"></p><p>Copy your Bridge key before leaving this page. Disconnect clears local keys but does not revoke server access.</p></div><div id="gha-private-controls"'+(privateMode?'':' hidden')+'><p>Use the verified Bridge access above. Select a registered GitHub Actions connection.</p><label for="gha-project">Project</label><select id="gha-project"></select><label for="gha-connection">CI connection</label><select id="gha-connection"></select></div><p id="gha-status" role="status" aria-live="polite"></p><section id="gha-browser" hidden><p id="gha-scope"></p><p>Observed data only. Repository access and test coverage are not guaranteed by a registered key.</p><div class="actions"><button id="gha-refresh" type="button">Refresh runs</button><button id="gha-prev" type="button">Previous</button><button id="gha-next" type="button">Next</button></div><p id="gha-page"></p><p id="gha-page-info" class="small" role="status" aria-live="polite" hidden></p><div id="gha-runs"></div><section id="gha-run-panel" hidden><h3 id="gha-run-heading"></h3><div class="actions"><button id="gha-jobs" type="button">Load GitHub jobs</button><button id="gha-artifacts" type="button">Load GitHub artifacts</button><button id="gha-diagnose" type="button">Analyze run</button></div><div class="actions"><label for="gha-baseline">Baseline attempt</label><select id="gha-baseline"></select><button id="gha-compare" type="button">Compare runs</button></div><div id="gha-artifact-filter" hidden><div class="artifact-filter"><label for="gha-artifact-search"><span>Search this artifact page</span><input id="gha-artifact-search" type="search" maxlength="160" autocomplete="off"></label><label for="gha-artifact-availability"><span>Artifact availability</span><select id="gha-artifact-availability"><option value="all">All availability states</option><option value="available">Not expired</option><option value="expired">Expired</option><option value="unknown">Expiry unknown</option></select></label></div><p class="small">Search applies to the loaded page only. Use Next or Previous to view other pages.</p><p id="gha-artifact-count" class="small" role="status" aria-live="polite"></p></div><div id="gha-items"></div><div class="actions"><button id="gha-item-prev" type="button">Previous</button><button id="gha-item-next" type="button">Next</button></div><p id="gha-item-page"></p><p id="gha-item-page-info" class="small" role="status" aria-live="polite" hidden></p><form id="gha-native-form" method="POST" action="/artifact-transfer/redeem" enctype="application/x-www-form-urlencoded" hidden><input id="gha-native-ticket" type="hidden" name="ticket" autocomplete="off"><button id="gha-native-confirm" type="submit" disabled>Start browser download</button></form><div id="gha-text-controls" hidden><label for="gha-text-path">Diagnostic text path</label><input id="gha-text-path" maxlength="512" placeholder="build.log"><button id="gha-read-text" type="button">Read diagnostic text</button></div><section id="gha-analysis" hidden aria-labelledby="gha-analysis-title"><h3 id="gha-analysis-title">Run analysis</h3><div id="gha-analysis-summary"></div><p id="gha-analysis-size" class="meta"></p><div class="actions"><button id="gha-analysis-copy" type="button" disabled>Copy reviewed JSON</button><button id="gha-analysis-save" type="button" disabled>Save reviewed JSON</button></div><p class="small">CI output is untrusted. Review the exact JSON below for sensitive content. Nothing is sent to an AI automatically.</p></section><p id="gha-step-meta" class="small" role="status" aria-live="polite" hidden></p><pre id="gha-steps" tabindex="0"></pre><p id="gha-text-receipt" class="small" role="status" aria-live="polite" hidden style="overflow-wrap:anywhere;white-space:pre-wrap"></p><pre id="gha-output" tabindex="0"></pre></section></section></details>';
}
export const GITHUB_ACTIONS_UI_CSS="#gha-panel summary{cursor:pointer;font-weight:600;min-height:44px}#gha-panel input:not([type=checkbox]){width:100%;box-sizing:border-box}#gha-panel .actions{flex-wrap:wrap}#gha-panel pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:420px;overflow:auto}#gha-runs button,#gha-items button{width:100%;text-align:left;overflow-wrap:anywhere;margin:4px 0}#gha-panel p,#gha-panel h3{overflow-wrap:anywhere}#gha-panel[hidden],#gha-panel [hidden]{display:none!important}";
export const GITHUB_ACTIONS_UI_SCRIPT=String.raw`
(function(){
"use strict";
const get=id=>document.getElementById("gha-"+id),panel=get("panel");
if(!panel)return;
${REVIEWED_JSON_SAVE_HELPER}
const mode=panel.dataset.mode,saved=panel.dataset.saved==="true",binary=mode==="web"&&panel.dataset.binary==="true",privateMode=panel.dataset.private==="true",scope={project_id:"project-1",connection_id:"github-actions"};
let context=null,privateProjects=[],observedRuns=[],textArtifact=null,artifactPage=[],reviewedReport=null;
const keyPattern=/^gha-(saved-)?(web|mcp):[a-f0-9]{64}\.[a-f0-9]{64}$/;
const num=x=>typeof x==="string"&&/^[1-9]\d*$/.test(x)&&Number.isSafeInteger(Number(x))&&String(Number(x))===x;
function identity(id,kind){
 if(typeof id!=="string"||id.length>90)return null;
 const parts=id.split(":");const length=kind==="job"?4:3;
 return parts.length===length&&parts[0]==="gha-"+kind&&parts.slice(1).every(num)?parts.slice(1):null;
}
let token="",verified=false,epoch=0,controller=null,page=1,more=false,run=null,itemKind="",itemPage=1,itemMore=false,sequence=0,nativeTicket=null;
function say(key){window.bridgeSetUiText?window.bridgeSetUiText(get("status"),key):get("status").textContent=key;}
function controls(){
 const busy=!!controller;
 get("native-confirm").disabled=busy||!nativeTicket||Date.now()>=nativeTicket.expires;
 get("read-text").disabled=busy||!textArtifact;
 if(get("analysis-copy"))get("analysis-copy").disabled=busy||!reviewedReport;
 if(get("analysis-save"))get("analysis-save").disabled=busy||!reviewedReport;
 if(get("artifact-filter")){get("artifact-search").disabled=busy;get("artifact-availability").disabled=busy;}
 get("diagnose").disabled=busy||!run;get("baseline").disabled=busy||!run||get("baseline").options.length<2;get("compare").disabled=busy||!run||!get("baseline").value||get("baseline").value===run;
 for(const id of ["create","connect","copy","revoke","refresh","jobs","artifacts","key","repository","repository-id","pat"])get(id).disabled=busy;
 if(get("retain"))get("retain").disabled=busy;
 get("refresh").disabled=busy||!verified;
 get("project").disabled=busy||!context||privateProjects.length<2;get("connection").disabled=busy||!context||get("connection").options.length<2;
 get("prev").disabled=busy||!verified||page<=1;get("next").disabled=busy||!verified||!more||page>=10;
 get("item-prev").disabled=busy||!itemKind||itemPage<=1;get("item-next").disabled=busy||!itemKind||!itemMore||itemPage>=10;
}
function abort(){epoch++;if(controller)controller.abort();controller=null;}
function clearNative(){nativeTicket=null;get("native-ticket").value="";get("native-form").hidden=true;get("native-confirm").disabled=true;}
function clearArtifactTextReceipt(){
 const n=get("text-receipt");if(!n)return;
 n.hidden=true;if(window.bridgeSetUiText)window.bridgeSetUiText(n,"");else n.textContent="";
 delete n.dataset.uiText;delete n.dataset.uiFormat;
}
function showArtifactTextReceipt(id,path,output){
 // Display only the captured coordinates of the previously admitted body, not the live path input.
 const n=get("text-receipt");if(!n)return;
 const bytes=new TextEncoder().encode(output).length;
 const format=tr=>tr("Last displayed artifact text")+": "+tr("Artifact ID")+" "+id+" · "+tr("Diagnostic text path")+": "+path+
  " · "+tr(bytes?"Returned text displayed":"The returned text is empty.")+" · "+tr("Displayed text (UTF-8 bytes)")+": "+bytes+
  " · "+tr("Artifact file only; original provider completeness is not verified.");
 n.hidden=false;if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(n,format);else n.textContent=format(key=>key);
}
function clearDisplayedSteps(){
 get("steps").textContent="";
 const n=get("step-meta");if(!n)return;
 n.hidden=true;if(window.bridgeSetUiText)window.bridgeSetUiText(n,"");else n.textContent="";
 delete n.dataset.uiText;delete n.dataset.uiFormat;
}
function showDisplayedStepMetadata(jobId,count){
 // Only the already rendered nativeSteps rows, never a step log receipt.
 const n=get("step-meta");if(!n)return;
 const format=t=>t("Observed step metadata (not step logs)")+" · "+t("Job ID")+": "+jobId+" · "+
  (count?t("Observed step rows")+": "+count:t("No observed step rows returned (0); this does not establish that no steps ran."))+
  " · "+t("Provider-original completeness not independently verified.");
 n.hidden=false;
 if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(n,format);else n.textContent=format(window.bridgeTranslate||((key)=>key));
}
function clearObservedPageInfo(id){
 const n=get(id);if(!n)return;
 n.hidden=true;if(window.bridgeSetUiText)window.bridgeSetUiText(n,"");else n.textContent="";
 delete n.dataset.uiText;delete n.dataset.uiFormat;
}
function showObservedPageInfo(id,kind,page,count,hasMore){
 // Page-local received rows only, no provider totals or completeness inference.
 const n=get(id);if(!n)return;
 const label=kind==="run"?"Run rows received on this page":kind==="job"?"Job rows received on this page":"Artifact rows received on this page (before filtering)";
 const next=hasMore?(page>=10?"More pages indicated; this view is limited to 10 pages.":"Next page indicated by this response."):"No next page indicated; catalog completeness is not verified.";
 const format=t=>t(label)+": "+count+" · "+t(next);
 n.hidden=false;if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(n,format);else n.textContent=format(window.bridgeTranslate||((key)=>key));
}
function clearText(){textArtifact=null;get("text-controls").hidden=true;get("text-path").value="";clearArtifactTextReceipt();}
function resetArtifactPage(){artifactPage=[];const box=get("artifact-filter");if(box){box.hidden=true;get("artifact-search").value="";get("artifact-availability").value="all";get("artifact-count").textContent="";delete get("artifact-count").dataset.uiFormat;delete get("artifact-count").dataset.uiText;}}
function clearAnalysis(){reviewedReport=null;if(get("analysis")){get("analysis").hidden=true;get("analysis-summary").replaceChildren();get("analysis-size").textContent="";delete get("analysis-size").dataset.uiFormat;get("analysis-copy").disabled=true;if(get("analysis-save"))get("analysis-save").disabled=true;}}
function clearRun(){clearAnalysis();clearNative();clearText();resetArtifactPage();run=null;get("baseline").replaceChildren();itemKind="";itemPage=1;itemMore=false;get("run-panel").hidden=true;var heading=get("run-heading");if(window.bridgeSetUiText)window.bridgeSetUiText(heading,"");else heading.textContent="";delete heading.dataset.uiText;delete heading.dataset.uiFormat;get("items").replaceChildren();clearDisplayedSteps();get("output").textContent="";get("item-page").textContent="";clearObservedPageInfo("item-page-info");}
function disconnect(){abort();token="";verified=false;page=1;more=false;get("key").value="";get("pat").value="";get("scope").textContent="";get("retention").textContent="";get("runs").replaceChildren();clearObservedPageInfo("page-info");get("browser").hidden=true;clearRun();controls();}
const messages={401:"GitHub Bridge key invalid or expired.",404:"GitHub Actions connection unavailable.",422:"GitHub access or report could not be verified.",429:"Rate limited. Wait before requesting again."};
async function bounded(response,signal){
 if(signal.aborted){try{void response.body?.cancel().catch(()=>{});}catch{}throw Error("GitHub request cancelled.");}
 if(!response.body)throw Error("Invalid GitHub response.");
 const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let text="",size=0;
 const check=()=>{if(signal.aborted)throw Error("GitHub request cancelled.");};
 const readNext=()=>new Promise((resolve,reject)=>{
  const stop=()=>{signal.removeEventListener("abort",stop);reject(Error("GitHub request cancelled."));};
  if(signal.aborted){stop();return;}
  signal.addEventListener("abort",stop,{once:true});
  try{reader.read().then(part=>{signal.removeEventListener("abort",stop);resolve(part);},error=>{signal.removeEventListener("abort",stop);reject(error);});}
  catch(error){signal.removeEventListener("abort",stop);reject(error);}
 });
 try{for(;;){check();const {done,value}=await readNext();check();if(done)break;size+=value.byteLength;if(size>400000)throw Error("Invalid GitHub response.");text+=decoder.decode(value,{stream:true});}return text+decoder.decode();}
 finally{try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
}
async function request(path,method,payload,key,signal,extra={}){
 const response=await fetch(path,{method,headers:{...(payload?{"content-type":"application/json"}:{}),...(key?{Authorization:"Bearer "+key}:{}),...extra},...(payload?{body:JSON.stringify(payload)}:{}),credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:path==="/artifact-transfer/ticket"?"same-origin":"no-referrer",signal});
 if(!response.ok){try{void response.body?.cancel().catch(()=>{});}catch{}throw Error(messages[response.status]||"GitHub request failed.");}
 if(response.status===204)return null;
 return {text:await bounded(response,signal),type:response.headers.get("content-type")||""};
}
async function read(path,tool,args,signal){
 if(privateMode){if(!context||!verified)throw Error("GitHub request failed.");return context.read(path,tool,args,signal);}
 let data;
 if(mode==="web"){
  const url=new URL(path,location.origin);for(const [k,v] of Object.entries(args))url.searchParams.set(k,String(v));
  data=JSON.parse((await request(url.pathname+url.search,"GET",null,token,signal)).text);
 }else{
  const id=++sequence,protocol="2026-07-28";
  const raw=await request("/browser/mcp","POST",{jsonrpc:"2.0",id,method:"tools/call",params:{name:tool,arguments:args,_meta:{"io.modelcontextprotocol/protocolVersion":protocol,"io.modelcontextprotocol/clientCapabilities":{}}}},token,signal,{"X-Znect-Browser":"1",Accept:"application/json, text/event-stream","MCP-Protocol-Version":protocol,"Mcp-Method":"tools/call","Mcp-Name":tool});
  let rpc;
  if(raw.type.includes("text/event-stream")){for(const block of raw.text.split(/\r?\n\r?\n/)){const value=block.split(/\r?\n/).filter(l=>l.startsWith("data:")).map(l=>l.slice(5).trimStart()).join("\n");if(value){const x=JSON.parse(value);if(x.id===id){rpc=x;break;}}}}else rpc=JSON.parse(raw.text);
  const items=rpc?.result?.content;
  if(!rpc||rpc.id!==id||rpc.jsonrpc!=="2.0"||rpc.error||rpc.result?.isError||!Array.isArray(items)||items.length!==1||items[0].type!=="text"||typeof items[0].text!=="string")throw Error("GitHub request failed.");
  data=JSON.parse(items[0].text);
 }
 return data;
}
function work(fn){
 abort();clearNative();if(reviewedReport)get("output").textContent="";clearAnalysis();const version=epoch,active=new AbortController();controller=active;controls();say("Checking access…");
 const timeout=setTimeout(()=>active.abort(),65000),current=()=>epoch===version&&!active.signal.aborted;
 return (async()=>{try{await fn(active.signal,current);}catch(e){if(epoch===version)say(active.signal.aborted?"GitHub request cancelled.":Object.values(messages).concat(["Invalid GitHub response.","GitHub request failed.","Invalid GitHub key or configuration."]).includes(e?.message)?e.message:"GitHub request failed.");}
 finally{clearTimeout(timeout);if(epoch===version){controller=null;controls();}}})();
}
function validKey(value){const m=keyPattern.exec(value);return m&&m[2]===mode;}
function management(value){return value.startsWith("gha-saved-")?"/public/github-actions/"+mode+"/connection":"/public/github-actions/"+(mode==="mcp"?"mcp/":"")+"session";}
async function connect(value,signal,current){
 if(!validKey(value))throw Error("Invalid GitHub key or configuration.");
 token=value;verified=false;get("browser").hidden=true;clearRun();get("runs").replaceChildren();clearObservedPageInfo("page-info");
 const catalog=await read("/api/v1/projects","list_projects",{},signal);
 if(!current())return;
 const p=catalog?.projects;
 if(!Array.isArray(p)||p.length!==1||p[0].id!==scope.project_id||typeof p[0].name!=="string"||p[0].name.length>200||!Array.isArray(p[0].connections)||p[0].connections.length!==1||p[0].connections[0].id!==scope.connection_id||p[0].connections[0].provider!=="github-actions")throw Error("Invalid GitHub response.");
 verified=true;page=1;get("scope").textContent=p[0].name;get("browser").hidden=false;
 await loadRuns(1,signal,current);
}
function resultOf(data){if(!data||data.provider!=="github-actions"||data.project_id!==scope.project_id||data.connection_id!==scope.connection_id||data.read_only!==true||data.data_trust!=="untrusted_ci_output"||!data.result||typeof data.result!=="object")throw Error("Invalid GitHub response.");return data.result;}
function pageOf(data,n,kind,runId){
 const d=resultOf(data),items=d.items,ids=new Set();
 if(!Array.isArray(items)||items.length>10||d.page!==n||d.perPage!==10||typeof d.hasMore!=="boolean")throw Error("Invalid GitHub response.");
 for(const x of items){const id=identity(x?.id,kind);
  if(!id||ids.has(x.id)||kind==="job"&&(x.runId!==runId||id.slice(0,2).join(":")!==identity(runId,"run").join(":"))||kind==="artifact"&&(id[0]!==identity(runId,"run")[0]||x.attempt!==null||x.jobId!==null))throw Error("Invalid GitHub response.");ids.add(x.id);}
 return d;
}
function button(parent,label,fn,translated=false){const b=document.createElement("button");b.type="button";if(translated&&window.bridgeSetUiText)window.bridgeSetUiText(b,label);else b.textContent=label;b.onclick=()=>{if(!controller)fn();};parent.append(b);return b;}
function text(x,fallback=""){return typeof x==="string"?x.slice(0,256):fallback;}
function paging(node,n,hasMore){node.textContent=String(n)+(hasMore?" +":"");}
// Human view only: use the already returned normalized run identity.
// Creation time is the observed provider timestamp, not an execution time.
function runDisplayLabel(row){
 const base=[row.id,text(row.name),text(row.status),text(row.branch)].filter(Boolean).join(" · ");
 const commit=typeof row.commitSha==="string"&&/^[0-9a-f]{40}$/i.test(row.commitSha)?row.commitSha:null;
 const value=row.createdAt;
 const ms=typeof value==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)?Date.parse(value):NaN;
 const created=Number.isFinite(ms)&&new Date(ms).toISOString()===value?value:null;
 return t=>base+" · "+t("Commit revision")+": "+(commit??t("Unknown"))+" · "+t("Observed creation time")+": "+(created??t("Unknown"));
}
function setRunDisplayLabel(node,render){
 if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(node,render);
 else node.textContent=render(window.bridgeTranslate||((key)=>key));
}
async function loadRuns(n,signal,current){
 if(!verified)return;
 const d=pageOf(await read("/api/v1/github-actions/runs","github_actions_list_runs",{...scope,limit:10,page:n},signal),n,"run");
 if(!current())return;
 page=n;more=d.hasMore;clearRun();observedRuns=d.items;get("runs").replaceChildren();clearObservedPageInfo("page-info");paging(get("page"),page,more);showObservedPageInfo("page-info","run",page,d.items.length,more);
 for(const x of d.items){
  const label=runDisplayLabel(x);
  const row=button(get("runs"),label(key=>key),()=>{clearAnalysis();clearNative();clearText();resetArtifactPage();run=x.id;itemKind="";setRunDisplayLabel(get("run-heading"),label);get("run-panel").hidden=false;fillBaselines();get("items").replaceChildren();get("item-page").textContent="";clearObservedPageInfo("item-page-info");clearDisplayedSteps();get("output").textContent="";controls();});
  setRunDisplayLabel(row,label);
 }
 say(d.items.length?"GitHub data loaded.":"No GitHub runs in this page.");
}
function fillBaselines(){
 const select=get("baseline");select.replaceChildren();const prompt=document.createElement("option");prompt.value="";prompt.textContent=window.bridgeTranslate?window.bridgeTranslate("Select baseline attempt"):"Select baseline attempt";select.append(prompt);
 for(const x of observedRuns)if(x.id!==run&&identity(x.id,"run")){const option=document.createElement("option");option.value=x.id;setRunDisplayLabel(option,runDisplayLabel(x));select.append(option);}
 select.value="";controls();
}
get("baseline").addEventListener("change",()=>{if(reviewedReport?.kind==="comparison"){clearAnalysis();get("output").textContent="";}controls();});
get("read-text").onclick=()=>work(async(signal,current)=>{
 const id=textArtifact,selected=run,path=get("text-path").value.trim();
 if(!id||!selected||!path||path.length>512)return;
 const data=resultOf(await read("/api/v1/github-actions/artifacts/"+id+"/text","github_actions_read_text_artifact",{...scope,artifact_id:id,artifact_path:path},signal));
 if(data.artifact_id!==id||data.artifact_path!==path||data.attempt!==null||data.job_id!==null||data.archive_sha256_verified!==true||typeof data.output!=="string"||data.output.length>12000)throw Error("Invalid GitHub response.");
 if(current()&&run===selected&&textArtifact===id){clearDisplayedSteps();get("output").textContent=data.output;showArtifactTextReceipt(id,path,data.output);say("GitHub data loaded.");}
});
// UI-only projections of already authenticated, bounded provider reports.
// Do not display a combined job log as a step log or absence as resolution.
function diagnosticView(data,selected){
 const a=data.intelligent_diagnostics,valid=n=>Number.isSafeInteger(n)&&n>=0,signature=v=>typeof v==="string"&&v.length<=160&&/^cibridge-rules-v1:[a-z0-9-]+:[a-z0-9_]+$/.test(v);
 const fail=()=>{throw Error("Invalid GitHub response.");};
 if(data.diagnostic_report_version!==1||data.run?.id!==selected||data.diagnostic_scope!=="observed_failed_combined_job_log_excerpts_only"||data.step_logs_verified!==false||data.provider_full_log_verified!==false||data.run_test_coverage_verified!==false||data.incomplete!==true||!valid(data.observed_jobs)||data.observed_jobs>20||!valid(data.failed_jobs_observed)||data.failed_jobs_observed>data.observed_jobs||!Array.isArray(data.inspected_jobs)||data.inspected_jobs.length>3||data.inspected_jobs.length>data.failed_jobs_observed||data.failed_jobs_not_inspected!==data.failed_jobs_observed-data.inspected_jobs.length)fail();
 const inspected=new Set();
 const runParts=identity(selected,"run");if(!runParts)fail();
 for(const x of data.inspected_jobs){
  const job=identity(x?.job_id,"job");if(!job||job.slice(0,2).join(":")!==runParts.join(":")||inspected.has(x.job_id)||!valid(x.source_bytes_read)||x.source_bytes_read>1048576||typeof x.excerpt_truncated!=="boolean"||typeof x.source_truncated!=="boolean")fail();inspected.add(x.job_id);
 }
 if(!a||a.root_cause_status!=="unconfirmed"||a.analysis_version!==1||a.evidence_reference_scope!=="this_report_only"||a.fingerprint_scope!=="normalized_rule_signature"||a.coverage?.incomplete!==true||!valid(a.coverage.lines_inspected)||!Array.isArray(a.evidence)||a.evidence.length>280||!Array.isArray(a.findings)||a.findings.length>32)fail();
 for(const e of a.evidence)if(!e||e.run_id!==selected||!inspected.has(e.job_id)||e.step_num!==null||e.execution!==undefined||e.stream!=="combined"||!valid(e.line_start)||e.line_start<1||!valid(e.line_end)||e.line_end<e.line_start||e.line_end>2000)fail();
 const seen=new Set(),findings=[];
 for(const x of a.findings){if(!x||!signature(x.fingerprint)||seen.has(x.fingerprint)||x.hypothesis!=="possible_cause"||x.observation!=="pattern_match"||!["moderate","high"].includes(x.confidence)||typeof x.recommendation!=="string"||x.recommendation.length>256||!valid(x.occurrences)||x.occurrences===0||!Array.isArray(x.evidence_ids)||x.evidence_ids.length<1||x.evidence_ids.length>8||x.evidence_ids.length>x.occurrences||new Set(x.evidence_ids).size!==x.evidence_ids.length||!x.evidence_ids.every(i=>valid(i)&&i<a.evidence.length))fail();seen.add(x.fingerprint);findings.push({...x,coordinates:x.evidence_ids.map(i=>a.evidence[i])});}
 return {findings,observed:data.observed_jobs,failed:data.failed_jobs_observed,inspected:inspected.size,lines:a.coverage.lines_inspected};
}
function comparisonView(data,baseline,selected){
 const fail=()=>{throw Error("Invalid GitHub response.");},natural=n=>Number.isSafeInteger(n)&&n>=0,counts=n=>n===null||natural(n);
 if(data.comparison_version!==1||data.scope?.project_id!==scope.project_id||data.scope?.connection_id!==scope.connection_id||data.scope?.provider!=="github-actions"||data.baseline_run_id!==baseline||data.current_run_id!==selected||baseline===selected||data.resolution_verified!==false||data.incomplete!==true||data.attempt_identity!=="verified_exact_attempt_ids"||!["same","different","unknown"].includes(data.branch_relation)||typeof data.compatible!=="boolean"||!Array.isArray(data.findings)||data.findings.length>64)fail();
 const a=identity(baseline,"run"),b=identity(selected,"run");if(!a||!b||data.baseline_attempt!==Number(a[1])||data.current_attempt!==Number(b[1])||data.baseline_native_run_id!==a[0]||data.current_native_run_id!==b[0]||data.comparison_basis!=="observed_failed_combined_job_log_excerpts_only")fail();
 function evidence(items,id,parts){return Array.isArray(items)&&items.length<=8&&items.every(e=>{const job=identity(e?.job_id,"job");return job&&job.slice(0,2).join(":")===parts.join(":")&&e.run_id===id&&e.step_num===null&&e.execution===undefined&&e.stream==="combined"&&natural(e.line_start)&&e.line_start>=1&&natural(e.line_end)&&e.line_end>=e.line_start&&e.line_end<=2000;});}
 const seen=new Set();
 for(const x of data.findings){if(!x||typeof x.fingerprint!=="string"||x.fingerprint.length>160||!/^cibridge-rules-v1:[a-z0-9-]+:[a-z0-9_]+$/.test(x.fingerprint)||seen.has(x.fingerprint)||!["repeated","baseline_unknown","current_unknown","unknown"].includes(x.status)||!data.compatible&&x.status!=="unknown"||!counts(x.baseline_occurrences)||!counts(x.current_occurrences)||!evidence(x.baseline_evidence,baseline,a)||!evidence(x.current_evidence,selected,b)||x.baseline_evidence.length>(x.baseline_occurrences??0)||x.current_evidence.length>(x.current_occurrences??0))fail();seen.add(x.fingerprint);}
 const m=data.job_comparison;if(!m||m.attempt_identity_verified!==true||m.execution_equivalence_verified!==false||m.duration_unit!=="ms"||m.test_counts_are_observed_records_not_suite_totals!==true||m.test_source!=="unsupported_run_artifacts_not_job_attributed"||m.incomplete!==true||!Array.isArray(m.pairs)||m.pairs.length>20||(data.branch_relation!=="same"&&m.pairs.length))fail();
 for(const x of m.pairs){const l=identity(x?.baseline_job_id,"job"),r=identity(x?.current_job_id,"job");if(!l||!r||l.slice(0,2).join(":")!==a.join(":")||r.slice(0,2).join(":")!==b.join(":")||typeof x.job_name!=="string"||x.job_name.length>256||!counts(x.baseline_duration_ms)||!counts(x.current_duration_ms)||!(x.delta_duration_ms===null||Number.isSafeInteger(x.delta_duration_ms))||x.observed_test_records!==null||x.delta_duration_ms!==(x.baseline_duration_ms===null||x.current_duration_ms===null?null:x.current_duration_ms-x.baseline_duration_ms))fail();}
 return {findings:data.findings,pairs:m.pairs,branch:data.branch_relation};
}
function analysisLine(parent,tag,format){
 const n=document.createElement(tag);if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(n,format);else n.textContent=format(key=>key);parent.append(n);return n;
}
// Present only the admitted coordinate count and observed denominator, never full log coverage.
function analysisEvidenceCoverage(shown,count,tr){
 const base=tr("Returned evidence coordinates / observed matches")+": "+shown+" / "+(count===null?tr("Not available"):count);
 return base+(count===null?" · "+tr("Observed match count not supplied."):count===0?" · "+tr("No observed matches in the returned finding."):shown<count?" · "+tr("Some observed matches have no returned coordinate."):"");
}
function showAnalysis(envelope,view,kind,selected,baseline=null){
 resultOf(envelope);
 const serialized=JSON.stringify(envelope,null,2);const bytes=new TextEncoder().encode(serialized).length;if(bytes>600000)throw Error("Invalid GitHub response.");
 const box=get("analysis-summary");box.replaceChildren();
 const line=(key)=>analysisLine(box,"p",tr=>tr(key));
 if(kind==="diagnostic"){
  line("Root cause is unconfirmed. Rule confidence is not causal probability.");line("Coverage is incomplete.");line("Combined job log excerpts only. Step logs and complete provider logs are not verified.");
  analysisLine(box,"p",tr=>tr("Observed jobs")+": "+view.observed+" · "+tr("Observed failed jobs")+": "+view.failed+" · "+tr("Inspected failed jobs")+": "+view.inspected+" · "+tr("Inspected lines")+": "+view.lines);
  if(!view.findings.length)line("No rule matches in the observed excerpts.");
  for(const x of view.findings){const card=document.createElement("section");card.className="workflow";analysisLine(card,"h4",()=>x.fingerprint);analysisLine(card,"p",tr=>tr("Possible cause")+" · "+tr("Rule confidence")+": "+tr(x.confidence)+" · "+tr("Occurrences")+": "+x.occurrences);analysisLine(card,"p",tr=>tr(x.recommendation));const details=document.createElement("details");analysisLine(details,"summary",tr=>tr("Evidence coordinates"));analysisLine(details,"p",tr=>tr("Coordinates refer only to inspected excerpts, not full logs."));const shown=x.coordinates.length,observed=x.occurrences;analysisLine(details,"p",tr=>analysisEvidenceCoverage(shown,observed,tr));for(const e of x.coordinates)analysisLine(details,"p",tr=>e.job_id+" · "+tr("Combined log excerpt")+" · "+tr("Lines")+" "+e.line_start+"–"+e.line_end);card.append(details);box.append(card);}
 }else{
  line("Observed comparison only; resolution is not verified.");line("Execution equivalence is not verified.");line("Coverage is incomplete.");line("GitHub test records cannot be attributed to individual jobs.");
  if(view.branch!=="same")line("Different or unknown branch; job equivalence is not established.");
  analysisLine(box,"h4",tr=>tr("Comparison findings"));
  for(const x of view.findings){const card=document.createElement("section");card.className="workflow";analysisLine(card,"p",tr=>x.fingerprint+" · "+tr(x.status)+" · "+(x.baseline_occurrences===null?tr("Not available"):x.baseline_occurrences)+" → "+(x.current_occurrences===null?tr("Not available"):x.current_occurrences));const details=document.createElement("details");analysisLine(details,"summary",tr=>tr("Evidence coordinates"));analysisLine(details,"p",tr=>tr("Coordinates refer only to inspected excerpts, not full logs."));for(const [role,items,observed] of [["Baseline run",x.baseline_evidence,x.baseline_occurrences],["Current run",x.current_evidence,x.current_occurrences]]){analysisLine(details,"h4",tr=>tr(role));const shown=items.length;analysisLine(details,"p",tr=>analysisEvidenceCoverage(shown,observed,tr));for(const e of items)analysisLine(details,"p",tr=>e.run_id+" · "+e.job_id+" · "+tr("Combined log excerpt")+" · "+tr("Lines")+" "+e.line_start+"–"+e.line_end);}card.append(details);box.append(card);}
  analysisLine(box,"h4",tr=>tr("Matched job observations"));
  if(!view.pairs.length)line("No comparable job pairs were observed.");
  for(const x of view.pairs){const row=document.createElement("section");row.className="workflow";analysisLine(row,"p",tr=>x.job_name+" · "+tr("Duration delta (ms)")+": "+(x.delta_duration_ms===null?tr("Not available"):x.delta_duration_ms));const baselineJob=x.baseline_job_id,currentJob=x.current_job_id;analysisLine(row,"p",tr=>tr("Baseline run")+" · "+tr("Job ID")+": "+baselineJob+" · "+tr("Current run")+" · "+tr("Job ID")+": "+currentJob);if(window.bridgeAppendDurationPair)window.bridgeAppendDurationPair(row,x.baseline_duration_ms,x.current_duration_ms);box.append(row);}
 }
 get("analysis").hidden=false;reviewedReport={serialized,kind,baseline,run:selected,project:scope.project_id,connection:scope.connection_id};clearDisplayedSteps();clearArtifactTextReceipt();get("output").textContent=serialized;
 if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(get("analysis-size"),tr=>tr("Report size")+": "+bytes+" B");else get("analysis-size").textContent="Report size: "+bytes+" B";
}
function currentReviewedReport(){const r=reviewedReport;return !controller&&verified&&r&&r.run===run&&r.project===scope.project_id&&r.connection===scope.connection_id&&(r.kind!=="comparison"||r.baseline===get("baseline").value)&&get("output").textContent===r.serialized?r:null;}
if(get("analysis-save"))get("analysis-save").onclick=()=>{const r=currentReviewedReport();if(r)say(requestReviewedJsonDownload(r.serialized,r.project));};
get("analysis-copy").onclick=async()=>{const r=currentReviewedReport();if(!r)return;try{await navigator.clipboard.writeText(r.serialized);if(reviewedReport===r)say("Reviewed JSON copied. Nothing has been sent to an AI.");}catch{if(reviewedReport===r)say("Clipboard access is unavailable in this browser.");}};
get("diagnose").onclick=()=>work(async(signal,current)=>{
 const selected=run;if(!selected)return;
 const envelope=await read("/api/v1/github-actions/runs/"+selected+"/diagnostics","github_actions_diagnose_run",{...scope,run_id:selected},signal);
 if(current()&&run===selected){const data=resultOf(envelope);showAnalysis(envelope,diagnosticView(data,selected),"diagnostic",selected);say("GitHub data loaded.");}
});
get("compare").onclick=()=>work(async(signal,current)=>{
 const selected=run,baseline=get("baseline").value;if(!selected||!observedRuns.some(x=>x.id===baseline)||selected===baseline)return;
 const envelope=await read("/api/v1/github-actions/comparison","github_actions_compare_runs",{...scope,baseline_run_id:baseline,current_run_id:selected},signal);
 if(current()&&run===selected&&get("baseline").value===baseline){const data=resultOf(envelope);showAnalysis(envelope,comparisonView(data,baseline,selected),"comparison",selected,baseline);say("GitHub data loaded.");}
});
function combinedLogBodyReceipt(output){
 // The existing response guard has already admitted a bounded string.
 // Count only the body, not the JSON metadata displayed beside it.
 const bytes=new TextEncoder().encode(output).length;
 const format=tr=>tr("Combined job log body")+": "+tr(bytes?"Returned text displayed":"The returned log body is empty; metadata is not log text.")+
  " · "+bytes+" B UTF-8 · "+tr("Metadata not included in this count.")+" · "+tr("Combined job excerpt; step logs and provider-original completeness are not verified.");
 if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(get("status"),format);else get("status").textContent=format(key=>key);
}
function artifactTestObservation(summary){
 // Presentation only, after the existing response guard. No inferred suite total.
 const {count_scope,status,total,passed,failed,skipped,unknown,incomplete}=summary;
 const natural=n=>Number.isSafeInteger(n)&&n>=0;
 const consistent=count_scope==="observed_records"&&[total,passed,failed,skipped,unknown].every(natural)&&passed+failed+skipped+unknown===total;
 let message="Observed test counts unavailable or inconsistent.",showCounts=false;
 if(consistent){
  if(status==="unavailable"&&incomplete===true&&total===0)message="Test observations unavailable; counts are unknown.";
  else if(status==="empty"&&incomplete===false&&total===0)message="No observed records returned (0); this does not establish that no tests ran.";
  else if(total>0&&(status==="available"&&incomplete===false||status==="partial"&&incomplete===true))showCounts=true;
 }
 const format=tr=>tr("Artifact test observations")+": "+(showCounts?
  tr("Observed records (not suite totals)")+": "+total+" · "+tr("Passed")+": "+passed+" · "+tr("Failed")+": "+failed+" · "+tr("Skipped")+": "+skipped+" · "+tr("Unknown")+": "+unknown+
   (status==="partial"?" · "+tr("Partial summary; some records may be missing."):""):
  tr(message))+" · "+tr("Artifact only; attempt, job and full-run test coverage are not verified.");
 if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(get("status"),format);else get("status").textContent=format(key=>key);
}
async function loadItems(kind,n,signal,current){
 const selected=run;if(!selected||!identity(selected,"run"))return;
 clearNative();clearText();resetArtifactPage();itemKind="";itemMore=false;get("items").replaceChildren();clearDisplayedSteps();get("output").textContent="";get("item-page").textContent="";clearObservedPageInfo("item-page-info");
 const d=pageOf(await read("/api/v1/github-actions/runs/"+selected+"/"+(kind==="job"?"jobs":"artifacts"),kind==="job"?"github_actions_list_jobs":"github_actions_list_artifacts",{...scope,run_id:selected,limit:10,page:n},signal),n,kind,selected);
 if(!current()||run!==selected)return;
 clearText();itemKind=kind;itemPage=n;itemMore=d.hasMore;get("items").replaceChildren();clearDisplayedSteps();get("output").textContent="";paging(get("item-page"),n,itemMore);showObservedPageInfo("item-page-info",kind,n,d.items.length,itemMore);
 if(kind==="artifact"){artifactPage=d.items;if(get("artifact-filter"))get("artifact-filter").hidden=false;renderArtifactPage();}
 else for(const x of d.items){
   button(get("items"),[x.id,text(x.name),text(x.status)].filter(Boolean).join(" · "),()=>work(async(signal,current)=>{
    if(!Array.isArray(x.nativeSteps)||x.nativeSteps.length>500)throw Error("Invalid GitHub response.");
    get("steps").textContent=x.nativeSteps.map(step=>String(step.number)+" · "+text(step.name)+" · "+text(step.status)).join("\n");showDisplayedStepMetadata(x.id,x.nativeSteps.length);get("output").textContent="";
    const data=resultOf(await read("/api/v1/github-actions/jobs/"+x.id+"/logs","github_actions_get_job_logs",{...scope,job_id:x.id,view:"tail",max_chars:12000,...(mode==="web"?{log_version:2}:{})},signal));
    if(data.job_id!==x.id||data.run_id!==selected||data.log_scope!=="job_combined_log"||data.step_logs_verified!==false||typeof data.output!=="string"||data.output.length>30000)throw Error("Invalid GitHub response.");
    if(current()&&run===selected){get("output").textContent=JSON.stringify({job_id:data.job_id,coverage:data.coverage,provider_full_log_verified:data.provider_full_log_verified},null,2)+"\n\n"+data.output;combinedLogBodyReceipt(data.output);}
   }));
 }
 say(d.items.length?"GitHub data loaded.":"No GitHub items in this page.");
}
function renderArtifactPage(){
 if(itemKind!=="artifact"||!run)return;
 const selected=run,query=(get("artifact-search")?.value||"").slice(0,160).trim().toLowerCase(),availability=get("artifact-availability")?.value||"all",tr=key=>window.bridgeTranslate?window.bridgeTranslate(key):key;
 const rows=artifactPage.filter(x=>{const state=x.expired===true?"expired":x.expired===false?"available":"unknown";return ["all","available","expired","unknown"].includes(availability)&&(availability==="all"||availability===state)&&(!query||x.id.toLowerCase().includes(query)||text(x.name).toLowerCase().includes(query));});
 get("items").replaceChildren();
 const count=get("artifact-count");if(count){if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(count,t=>t("Matching artifacts on this page")+": "+rows.length+"/"+artifactPage.length);else count.textContent=tr("Matching artifacts on this page")+": "+rows.length+"/"+artifactPage.length;}
 for(const x of rows){
   const label=t=>[t("View test summary"),x.id,text(x.name),Number.isSafeInteger(x.size)&&x.size>=0?x.size+" B":t("Unknown size"),t(x.expired===true?"Expired":x.expired===false?"Not expired":"Expiry unknown")].filter(Boolean).join(" · ");
   const inspect=button(get("items"),label(tr),()=>work(async(signal,current)=>{
    if(run!==selected||itemKind!=="artifact"||!artifactPage.includes(x)||x.expired===true)return;
    clearNative();clearText();textArtifact=x.id;get("text-controls").hidden=false;clearDisplayedSteps();get("output").textContent="";
    const data=resultOf(await read("/api/v1/github-actions/artifacts/"+x.id+"/test-summary","github_actions_test_summary",{...scope,artifact_id:x.id},signal));
    if(data.artifact_id!==x.id||data.attempt!==null||data.job_id!==null||data.archive_sha256_verified!==true||data.run_test_coverage_verified!==false||!data.summary)throw Error("Invalid GitHub response.");
    if(current()&&run===selected){get("output").textContent=JSON.stringify(data,null,2);artifactTestObservation(data.summary);}
   }));
   if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(inspect,label);
   inspect.dataset.ghaInspect=x.id;inspect.disabled=x.expired===true;
   if(binary&&x.expired===false&&Number.isSafeInteger(x.size)&&x.size>=22&&x.size<=3000000000){
    button(get("items"),"Save artifact",()=>work(async(signal,current)=>{
     if(run!==selected||itemKind!=="artifact"||!artifactPage.includes(x)||x.expired!==false)return;
     clearNative();clearText();clearDisplayedSteps();get("output").textContent="";
     const selection={...scope,provider:"github-actions",artifact_id:x.id},started=Date.now();
     const data=privateMode?await context.issue(selection,signal):JSON.parse((await request("/artifact-transfer/ticket","POST",selection,token,signal)).text);
     if(data.format!=="native-post-v1"||typeof data.ticket!=="string"||data.ticket.length>8192||!/^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$/.test(data.ticket)||data.expires_in_seconds!==60)throw Error("Invalid GitHub response.");
     if(current()&&run===selected){nativeTicket={ticket:data.ticket,expires:started+55000,run:selected};get("native-form").hidden=false;say("Confirm browser download.");}
    }),true).dataset.ghaDownload=x.id;
   }
 }
 if(!rows.length&&count){if(window.bridgeSetUiFormat)window.bridgeSetUiFormat(count,t=>t("No matching artifacts")+" · "+rows.length+"/"+artifactPage.length);else count.textContent=tr("No matching artifacts")+" · 0/"+artifactPage.length;}
}
function changeArtifactFilter(){if(controller||itemKind!=="artifact")return;clearAnalysis();clearNative();clearText();clearDisplayedSteps();get("output").textContent="";renderArtifactPage();controls();}
get("artifact-search")?.addEventListener("input",changeArtifactFilter);
get("artifact-availability")?.addEventListener("change",changeArtifactFilter);
// REST routes carry identity in their path, not duplicate query parameters.
// Strip tool-only coordinates before building the REST query.
const originalRead=read;
read=function(path,tool,args,signal){
 if(mode==="web"){const {run_id,job_id,artifact_id,...query}=args;return originalRead(path,tool,query,signal);}
 return originalRead(path,tool,args,signal);
};
get("native-form").addEventListener("submit",event=>{
 const grant=nativeTicket;
 if(!grant||controller||!verified||run!==grant.run||Date.now()>=grant.expires){event.preventDefault();clearNative();return;}
 nativeTicket=null;get("native-ticket").value=grant.ticket;get("native-confirm").disabled=true;
 say("Artifact passed to browser downloads");
 setTimeout(clearNative,0);
});
get("create").onclick=()=>work(async(signal,current)=>{
 const repository=get("repository").value.trim(),id=get("repository-id").value.trim(),pat=get("pat").value.trim(),retain=saved&&!!get("retain")?.checked;
 if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)||repository.length>160||repository.split("/").some(x=>x==="."||x==="..")||!num(id)||!/${GITHUB_ACTIONS_TOKEN_PATTERN.source}/.test(pat)||pat.length>${GITHUB_ACTIONS_TOKEN_MAX}||retain&&!pat.startsWith("github_pat_"))throw Error("Invalid GitHub key or configuration.");
 get("pat").value="";const path=retain?"/public/github-actions/"+mode+"/connection":"/public/github-actions/"+(mode==="mcp"?"mcp/":"")+"session";
 const data=JSON.parse((await request(path,"POST",{repository,repositoryId:Number(id),token:pat,...(retain?{retain:true}:{})},"",signal)).text);
 const key=mode==="web"?data.webToken:data.mcpToken;
 if(data.provider!=="github-actions"||data.mode!==mode||!validKey(key)||key.startsWith("gha-saved-")!==retain)throw Error("Invalid GitHub response.");
 if(!current())return;get("key").value=key;
 if(retain){if(data.retention!=="until_deleted"||data.saved!==true)throw Error("Invalid GitHub response.");get("retention").textContent=window.bridgeTranslate?window.bridgeTranslate("Saved until deleted; GitHub token expiry still applies."):"Saved until deleted; GitHub token expiry still applies.";}
 else {if(typeof data.expiresAt!=="string"||!Number.isFinite(Date.parse(data.expiresAt)))throw Error("Invalid GitHub response.");get("retention").textContent=(window.bridgeTranslate?window.bridgeTranslate("Expires"):"Expires")+": "+new Date(data.expiresAt).toLocaleString();}
 say("GitHub connection created. Copy your key.");await connect(key,signal,current);
});
get("connect").onclick=()=>work((signal,current)=>connect(get("key").value.trim(),signal,current));
get("copy").onclick=async()=>{const key=get("key").value.trim();if(!validKey(key)){say("Invalid GitHub key or configuration.");return;}try{await navigator.clipboard.writeText(key);say("Key copied.");}catch{get("key").select();say("Copy the selected key manually.");}};
get("revoke").onclick=()=>{const key=get("key").value.trim();if(!validKey(key)){say("Invalid GitHub key or configuration.");return;}if(!window.confirm(window.bridgeTranslate?window.bridgeTranslate("Revoke this GitHub connection?"):"Revoke this GitHub connection?"))return;work(async(signal,current)=>{await request(management(key),"DELETE",null,key,signal);if(current()){disconnect();say("GitHub connection revoked.");}});};
get("disconnect").onclick=()=>{disconnect();say("Disconnected. The server connection is not revoked.");};
get("refresh").onclick=()=>work((s,c)=>loadRuns(page,s,c));
get("prev").onclick=()=>work((s,c)=>loadRuns(Math.max(1,page-1),s,c));
get("next").onclick=()=>work((s,c)=>loadRuns(Math.min(10,page+1),s,c));
get("jobs").onclick=()=>work((s,c)=>loadItems("job",1,s,c));
get("artifacts").onclick=()=>work((s,c)=>loadItems("artifact",1,s,c));
get("item-prev").onclick=()=>work((s,c)=>loadItems(itemKind,Math.max(1,itemPage-1),s,c));
get("item-next").onclick=()=>work((s,c)=>loadItems(itemKind,Math.min(10,itemPage+1),s,c));
get("key").addEventListener("input",()=>{abort();token="";verified=false;get("retention").textContent="";get("browser").hidden=true;clearRun();get("runs").replaceChildren();clearObservedPageInfo("page-info");controls();});
function privateSelection(resetConnection){
 abort();observedRuns=[];clearRun();page=1;more=false;get("runs").replaceChildren();clearObservedPageInfo("page-info");get("page").textContent="";
 const p=privateProjects.find(p=>p.id===get("project").value);
 if(resetConnection){
  get("connection").replaceChildren();
  for(const c of p?.connections??[]){const option=document.createElement("option");option.value=c.id;option.textContent=c.id;get("connection").append(option);}
 }
 const c=p?.connections.find(c=>c.id===get("connection").value);
 verified=!!context&&!!p&&!!c;scope.project_id=p?.id??"";scope.connection_id=c?.id??"";
 get("scope").textContent=verified?p.name+" · "+c.id:"";get("browser").hidden=!verified;
 if(verified)say("Select Refresh runs to inspect this connection.");controls();
}
if(privateMode&&typeof window.bridgeAttachGithub==="function"){
 window.bridgeAttachGithub(next=>{
  abort();context=null;verified=false;privateProjects=[];get("project").replaceChildren();get("connection").replaceChildren();get("runs").replaceChildren();clearObservedPageInfo("page-info");clearRun();get("browser").hidden=true;get("scope").textContent="";
  if(!next){say("Verify Bridge access first.");controls();return;}
  if(typeof next.read!=="function"||!Array.isArray(next.projects)){say("Invalid GitHub response.");controls();return;}
  const id=/^[a-z0-9][a-z0-9-]{1,62}$/;
  privateProjects=next.projects.filter(p=>p&&typeof p.id==="string"&&id.test(p.id)&&typeof p.name==="string"&&Array.isArray(p.connections)).map(p=>({...p,connections:p.connections.filter(c=>c?.provider==="github-actions"&&typeof c.id==="string"&&id.test(c.id))})).filter(p=>p.connections.length);
  context=next;
  for(const p of privateProjects){const option=document.createElement("option");option.value=p.id;option.textContent=p.name.slice(0,200);get("project").append(option);}
  if(privateProjects.length)privateSelection(true);else{say("No registered GitHub Actions connections.");controls();}
 });

 // Accept only a project/connection in this already authorized, current catalog.
 // Selection itself never requests provider data.
 window.bridgeOpenGithubScope=function(projectId,connectionId){
  if(!context||controller)return false;
  const p=privateProjects.find(p=>p.id===projectId),c=p?.connections.find(c=>c.id===connectionId);
  if(!p||!c)return false;
  get("project").value=p.id;
  get("connection").replaceChildren();
  for(const entry of p.connections){const option=document.createElement("option");option.value=entry.id;option.textContent=entry.id;get("connection").append(option);}
  get("connection").value=c.id;privateSelection(false);panel.open=true;
  if(typeof panel.scrollIntoView==="function")panel.scrollIntoView({block:"start"});
  return verified;
 };
 get("project").addEventListener("change",()=>privateSelection(true));get("connection").addEventListener("change",()=>privateSelection(false));
}
window.addEventListener("pagehide",disconnect);controls();
})();
`;

export function attachPrivateGithubPanel(html:string,mode:"web"|"mcp",binary=false):string{return localizeStaticMarkup(html.replace("</style>",GITHUB_ACTIONS_UI_CSS+"</style>").replace("</header>","</header>"+githubActionsPanel(mode,false,binary,true)).replace("</body>","<script>"+GITHUB_ACTIONS_UI_SCRIPT+"</script></body>"));}
