// Optional local-only repair preparation. No external fetch or contribution credential.
export const REPAIR_REVIEW_HELPERS=String.raw`
function repairNeed(ok){if(!ok)throw Error("repair_evidence_unavailable");}
function repairRecord(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);}
function repairUuid(x){return typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);}
function repairName(x){return typeof x==="string"&&x.length>0&&x.length<=160&&x===x.trim()&&!/[\u0000-\u001f\u007f]/.test(x);}
// Identical validation functions to the native Node evidence collector.
// Keep their exact source pinned by regression tests; never expose test identities.
const repairEvidenceTools=(function(){
 const need=repairNeed,match=(r,x)=>typeof x==="string"&&x===x.trim()&&r.test(x),SHA=/^[a-f0-9]{40}$/;
const ciId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const scopeId=/^[a-z0-9][a-z0-9-]{1,62}$/;
const safeLabel=x=>typeof x==='string'&&x.length>0&&x.length<=160&&x===x.trim()&&!/[\x00-\x1f\x7f]|\[REDACTED/i.test(x);
const passed=x=>x==='success'||x==='succeeded';
const failed=x=>x==='failed'||x==='failure';
const testPassed=x=>['success','passed','pass'].includes(x);
const testFailed=x=>['failure','failed','error'].includes(x);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const evidenceFail=code=>{throw Error(code)};
function usableBudget(value){return obj(value)&&value.limit_reached===false&&value.upstream_rate_limited===false;}
function circleRunEvidence(data,scope,id,expected){
 need(data.project?.id===scope.project_id&&data.project?.provider==='circleci'&&data.connection?.id===scope.connection_id&&data.connection?.provider==='circleci');
 const r=data.run,s=data.diagnostics_summary;
 need(obj(r)&&r.id===id&&r.projectId===scope.project_id&&r.providerPhase==='ended'&&(expected==='failure'?failed(r.status):passed(r.status))&&match(SHA,r.commitSha)&&safeLabel(r.branch)&&typeof r.createdAt==='string'&&Number.isFinite(Date.parse(r.createdAt)));
 need(obj(s)&&s.incomplete===false&&s.workflows_truncated===false&&s.jobs_truncated===false&&s.jobs_unavailable===false&&Array.isArray(data.workflows)&&data.workflows.length>0&&data.workflows.length<=10&&s.workflows_total===data.workflows.length&&s.workflows_inspected===data.workflows.length);
 const groups=new Set(),ids=new Set(),workflows=new Set(),inventory=[];let target;
 for(const row of data.workflows){
  const w=row?.workflow;need(obj(w)&&match(ciId,w.id)&&w.runId===id&&safeLabel(w.name)&&!groups.has(w.name)&&!workflows.has(w.id));groups.add(w.name);workflows.add(w.id);
  need(row.jobs_status==='available'&&row.jobs_truncated===false&&Array.isArray(row.jobs)&&row.jobs.length>0&&row.jobs.length<=40&&row.jobs_total===row.jobs.length);
  const names=new Set();for(const j of row.jobs){
   need(obj(j)&&match(ciId,j.id)&&j.projectId===scope.project_id&&j.runId===id&&j.workflowId===w.id&&safeLabel(j.name)&&!names.has(j.name)&&!ids.has(j.id));names.add(j.name);ids.add(j.id);
   const selected=w.name===scope.workflow_name&&j.name===scope.job_name;
   need(selected&&expected==='failure'?failed(j.status):passed(j.status));
   if(selected){need(!target);target=j.id;}
   inventory.push([w.name,j.name,w.id,j.id,j.status]);
  }
 }
 need(target);inventory.sort((a,b)=>JSON.stringify(a)<JSON.stringify(b)?-1:JSON.stringify(a)>JSON.stringify(b)?1:0);
 return {id,revision:r.commitSha,branch:r.branch,createdAt:r.createdAt,target,inventory};
}
function circleTestEvidence(data,scope,id,expected){
 need(data.job_id===id&&data.project_id===scope.project_id&&data.connection_id===scope.connection_id&&data.read_only===true&&data.data_trust==='untrusted_ci_output'&&data.format==='jsonl'&&data.truncated===false&&typeof data.results==='string'&&data.results.length<=40000&&!/\[REDACTED/i.test(data.results));
 const rows=new Map();let failures=0;
 for(const line of data.results.split(/\r?\n/)){
  if(!line.trim())continue;
  const t=JSON.parse(line);need(obj(t)&&safeLabel(t.name));
  // The provider text is untrusted. Reject ambiguous duplicate keys (including nested keys).
  const keys=new Set();for(const m of line.matchAll(/"(?:[^"\\]|\\.)*"/g)){
   if(/^\s*:/.test(line.slice(m.index+m[0].length))){const k=JSON.parse(m[0]);need(!keys.has(k));keys.add(k);}
  }
  const cls=t.classname??t.className??'',file=t.file??'',execution=t.execution??null;
  need((cls===''||safeLabel(cls))&&(file===''||safeLabel(file))&&(t.execution===undefined||Number.isSafeInteger(execution)&&execution>=0&&execution<=10000));
  if(t.classname!==undefined&&t.className!==undefined)need(t.classname===t.className);
  const state=t.result??t.status;need(typeof state==='string'&&(testPassed(state)||testFailed(state)));if(t.result!==undefined&&t.status!==undefined)need(t.result===t.status);
  const key=JSON.stringify([cls,t.name,file,execution]);need(!rows.has(key)&&rows.size<10000);
  const status=testPassed(state)?'passed':'failed';if(status==='failed')failures++;rows.set(key,status);
 }
 need(rows.size>0&&(expected==='failure'?failures>0:failures===0));
 return [...rows].sort(([a],[b])=>a<b?-1:a>b?1:0);
}
 return {usableBudget,circleRunEvidence,circleTestEvidence};
})();
async function prepareCircleRepairEvidence(read,scope,selection,isCurrent){
 const p=scope?.project,c=scope?.connection,a=selection?.before,b=selection?.after,w=selection?.workflow,j=selection?.job;
 repairNeed(typeof p==="string"&&/^[a-z0-9][a-z0-9-]{1,62}$/.test(p)&&typeof c==="string"&&/^[a-z0-9][a-z0-9-]{1,62}$/.test(c));
 repairNeed(repairUuid(a)&&repairUuid(b)&&a!==b&&repairName(w)&&repairName(j)&&!/\[REDACTED/i.test(w+j));
 const q="?"+new URLSearchParams({project_id:p,connection_id:c}),sc={project_id:p,connection_id:c,workflow_name:w,job_name:j};
 async function get(path){repairNeed(isCurrent());const value=await read(path);repairNeed(isCurrent()&&repairRecord(value)&&value.response_truncated!==true&&repairEvidenceTools.usableBudget(value.network_budget));return value;}
 const readRun=async(id,status)=>repairEvidenceTools.circleRunEvidence(await get("/api/v1/runs/"+id+q),sc,id,status);
 const readTests=async(id,status)=>repairEvidenceTools.circleTestEvidence(await get("/api/v1/jobs/"+id+"/tests"+q+"&max_chars=40000"),sc,id,status);
 const before=await readRun(a,"failure"),after=await readRun(b,"success");
 repairNeed(before.revision!==after.revision&&before.target!==after.target&&before.branch===after.branch&&Date.parse(before.createdAt)<Date.parse(after.createdAt));
 const names=x=>x.inventory.map(row=>row.slice(0,2));repairNeed(JSON.stringify(names(before))===JSON.stringify(names(after)));
 const priorIds=new Set(before.inventory.flatMap(row=>row.slice(2,4)));repairNeed(after.inventory.every(row=>!priorIds.has(row[2])&&!priorIds.has(row[3])));
 const prior=await readTests(before.target,"failure"),next=await readTests(after.target,"success");
 repairNeed(JSON.stringify(prior.map(x=>x[0]))===JSON.stringify(next.map(x=>x[0])));
 repairNeed(JSON.stringify(await readRun(a,"failure"))===JSON.stringify(before));repairNeed(JSON.stringify(await readRun(b,"success"))===JSON.stringify(after));
 repairNeed(JSON.stringify(await readTests(before.target,"failure"))===JSON.stringify(prior));repairNeed(JSON.stringify(await readTests(after.target,"success"))===JSON.stringify(next));
 const result={provider:"circleci",before:{revision:before.revision,run_id:a,result:"failure",tests_passed:false},after:{revision:after.revision,run_id:b,result:"success",tests_passed:true},observed:{tests:prior.length,failed_before:prior.filter(x=>x[1]==="failed").length,failed_after:0,scope:"same_observed_test_identity_set",causality_verified:false,execution_equivalence_verified:false}};
 const privateValues=[p,c,w,j,before.branch,...before.inventory.flatMap(row=>row.slice(0,4)),...after.inventory.flatMap(row=>row.slice(0,4)),...prior.flatMap(row=>JSON.parse(row[0]).slice(0,3))];
 Object.defineProperty(result,"privateValues",{value:Object.freeze(privateValues),enumerable:false});
 return result;
}
async function buildRepairPreview(evidence,selection,repo,origin,knowledge,cryptoApi,bridgeOrigin,privateKey){
 const url=new URL(origin);
 repairNeed(url.protocol==="https:"&&!url.username&&!url.password&&url.pathname==="/"&&!url.search&&!url.hash&&url.origin===origin&&origin.length<=512&&origin!==bridgeOrigin);
 const sensitive=/(?:https?[:/]|www\.|(?:gh[pousr]_|github_pat_|sk-|AKIA|ASIA)|(?:password|passwd|secret|token|private.key|authorization|bearer)\s*[:= ]|[A-Za-z0-9_+/-]{28,}|(?:^|\s)(?:\/|[A-Za-z]:\/)|\.git\b|\b(?:\d{1,3}\.){3}\d{1,3}\b)/i;
 const categories=["configuration","dependency","compilation","test","network","resource","permission","infrastructure","security"];
 const tools=["gradle","jdk","android-sdk","node","npm","typescript","python","rust","cmake","git","circleci","github-actions","other"];
 repairNeed(evidence?.provider==="circleci"&&evidence.observed?.scope==="same_observed_test_identity_set"&&evidence.observed.failed_before>0&&evidence.observed.failed_after===0);
 repairNeed(repairRecord(knowledge)&&Object.keys(knowledge).sort().join("|")==="category|limitations|remedy|signature|symptom|tool|version");
 knowledge={...knowledge,verification:"Same job reported matching observed test identities and failure to success",limitations:knowledge.limitations+"; observed records only, independent review required"};
 repairNeed(categories.includes(knowledge.category)&&tools.includes(knowledge.tool));
 repairNeed(typeof knowledge.signature==="string"&&/^[a-z][a-z0-9_-]{2,63}$/.test(knowledge.signature)&&knowledge.signature===knowledge.signature.trim()&&!sensitive.test(knowledge.signature));
 repairNeed(typeof knowledge.version==="string"&&/^(?:[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}|unknown)$/.test(knowledge.version)&&knowledge.version===knowledge.version.trim());
 for(const key of ["symptom","remedy","verification","limitations"]){const v=knowledge[key];repairNeed(typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9 ,.;:()_+/-]{0,319}$/.test(v)&&v===v.trim()&&!sensitive.test(v));}
 const prose=[knowledge.signature,knowledge.symptom,knowledge.remedy,knowledge.verification,knowledge.limitations].join(" ").toLowerCase();
 const privateIds=[repo,...repo.split("/"),selection.workflow,selection.job,selection.workflow+" / "+selection.job,evidence.before.revision,evidence.after.revision,evidence.before.run_id,evidence.after.run_id,...(evidence.privateValues||[]),privateKey||""].map(x=>x.toLowerCase()).filter(x=>x.length>=6);
 repairNeed(privateIds.every(x=>!prose.includes(x))&&(!privateKey||!origin.toLowerCase().includes(privateKey.toLowerCase())));
 const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
 const submission_id=hex(cryptoApi.getRandomValues(new Uint8Array(32)));
 const card={schema:1,submission_id,consent:"repair-opt-in-v1",provider:"circleci",...knowledge};
 const canonical=JSON.stringify(Object.fromEntries(Object.entries(card).sort(([a],[b])=>a<b?-1:a>b?1:0)));
 const digest=hex(new Uint8Array(await cryptoApi.subtle.digest("SHA-256",new TextEncoder().encode(origin+"\n"+canonical))));
 return {preview:{origin,card},digest};
}
function mountRepairReview(getScope,read,translate){
 const root=document.getElementById("repair-review");if(!root)return {reset:function(){}};
 const node=id=>document.getElementById("repair-"+id);
 if(!node("check")||!node("copy"))return {reset:function(){}};
 let generation=0,controller=null,pending=null;
 const keys=["category","signature","tool","version","symptom","remedy","limitations"];
 const fields=["before","after","workflow","job","repository","origin","consent","equivalent",...keys];
 function reset(){generation++;if(controller)controller.abort();controller=null;pending=null;node("preview").textContent="";node("digest").textContent="";node("status").textContent="";node("check").disabled=false;node("copy").disabled=true;node("reviewed").checked=false;node("reviewed").disabled=true;node("copy-digest").disabled=true;node("open-intake").hidden=true;node("open-intake").removeAttribute?.("href");}
 for(const id of fields)node(id).addEventListener("input",reset);
 root.addEventListener("toggle",function(){if(!root.open)reset();});
 node("reviewed").addEventListener("change",function(){const allowed=!!pending&&pending.current()&&node("reviewed").checked;node("copy").disabled=!allowed;node("copy-digest").disabled=!allowed;node("open-intake").hidden=!allowed;if(allowed)node("open-intake").setAttribute("href",pending.origin+"/review");else node("open-intake").removeAttribute?.("href");});
 node("check").addEventListener("click",async function(){
  reset();const s=getScope();if(!s||!node("consent").checked||!node("equivalent").checked){node("status").textContent=translate("Explicit permission and equivalent checks are required.");return;}
  const repo=node("repository").value.trim();
  if(!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo)){node("status").textContent=translate("Enter the private repository identity for local review.");return;}
  const selection={before:node("before").value.trim(),after:node("after").value.trim(),workflow:node("workflow").value.trim(),job:node("job").value.trim()};
  const serial=generation,abort=new AbortController();controller=abort;node("check").disabled=true;
  const timer=setTimeout(()=>abort.abort(),45000);
  const current=()=>{const n=getScope();return generation===serial&&!!n&&n.project===s.project&&n.connection===s.connection&&n.version===s.version&&node("consent").checked&&node("equivalent").checked&&!abort.signal.aborted;};
  try{
   const evidence=await prepareCircleRepairEvidence(path=>read(path,abort.signal),s,selection,current);if(!current())return;
   const knowledge=Object.fromEntries(keys.map(k=>[k,node(k).value.trim()]));
   const result=await buildRepairPreview(evidence,selection,repo,node("origin").value.trim(),knowledge,window.crypto,location.origin,s.key);if(!current())return;
   pending={serialized:JSON.stringify(result.preview,null,2),digest:result.digest,origin:result.preview.origin,current};node("preview").textContent=pending.serialized;node("digest").textContent=pending.digest;node("reviewed").disabled=false;
   node("status").textContent=translate("Observed failed and passed tests matched. Review the exact minimized card; nothing was sent. Causality requires separate review.");
  }catch{if(generation===serial)node("status").textContent=translate("Evidence incomplete or contribution invalid. Nothing was prepared or sent.");}
  finally{clearTimeout(timer);if(generation===serial){controller=null;node("check").disabled=false;}}
 });
 node("copy").addEventListener("click",async function(){const item=pending;if(!item||!item.current()||!node("reviewed").checked||node("preview").textContent!==item.serialized||node("digest").textContent!==item.digest)return;try{await navigator.clipboard.writeText(item.serialized);if(item===pending)node("status").textContent=translate("Reviewed contribution copied. Nothing sent. Save privately for the separate submit command.");}catch{if(item===pending)node("status").textContent=translate("Clipboard unavailable. Nothing sent.");}});
 node("copy-digest").addEventListener("click",async function(){const item=pending;if(!item||!item.current()||!node("reviewed").checked||node("digest").textContent!==item.digest)return;try{await navigator.clipboard.writeText(item.digest);}catch{if(item===pending)node("status").textContent=translate("Clipboard unavailable. Nothing sent.");}});
 return {reset:function(){reset();for(const id of fields){const field=node(id);if(field.type==="checkbox")field.checked=false;else if(field.tagName!=="SELECT")field.value="";else field.selectedIndex=0;}root.open=false;}};
}
`;

export const REPAIR_REVIEW_PANEL=`<details id="repair-review" class="panel"><summary>Contribute a verified repair (optional)</summary>
<p>Off by default. Prepare a minimized contribution after an equivalent failed and successful test. No log or code is uploaded. GitHub Actions attempt-level test evidence is not yet available through this panel.</p>
<label for="repair-before">Failed run UUID</label><input id="repair-before" autocomplete="off" maxlength="36" spellcheck="false">
<label for="repair-after">Successful run UUID</label><input id="repair-after" autocomplete="off" maxlength="36" spellcheck="false">
<label for="repair-workflow">Exact workflow name</label><input id="repair-workflow" autocomplete="off" maxlength="160">
<label for="repair-job">Exact job name</label><input id="repair-job" autocomplete="off" maxlength="160">
<label for="repair-repository">Private repository (owner/repo)</label><input id="repair-repository" autocomplete="off" maxlength="201" spellcheck="false">
<label for="repair-origin">Authorized intake HTTPS origin</label><input id="repair-origin" autocomplete="off" maxlength="512" spellcheck="false">
<label for="repair-category">Category</label><select id="repair-category"><option value="">Select</option><option value="configuration">configuration</option><option value="dependency">dependency</option><option value="compilation">compilation</option><option value="test">test</option><option value="network">network</option><option value="resource">resource</option><option value="permission">permission</option><option value="infrastructure">infrastructure</option><option value="security">security</option></select>
<label for="repair-tool">Tool</label><select id="repair-tool"><option value="">Select</option><option value="gradle">gradle</option><option value="jdk">jdk</option><option value="android-sdk">android-sdk</option><option value="node">node</option><option value="npm">npm</option><option value="typescript">typescript</option><option value="python">python</option><option value="rust">rust</option><option value="cmake">cmake</option><option value="git">git</option><option value="circleci">circleci</option><option value="github-actions">github-actions</option><option value="other">other</option></select>
<label for="repair-signature">Generalized error signature</label><input id="repair-signature" autocomplete="off" maxlength="64">
<label for="repair-version">Tool version (or unknown)</label><input id="repair-version" autocomplete="off" maxlength="20">
<label for="repair-symptom">symptom</label><input id="repair-symptom" autocomplete="off" maxlength="320">
<label for="repair-remedy">remedy</label><input id="repair-remedy" autocomplete="off" maxlength="320">
<p>Verification wording is generated from the observed CI test pair.</p>
<label for="repair-limitations">limitations</label><input id="repair-limitations" autocomplete="off" maxlength="320">
<p>Use short generalized English descriptions in this pilot. Do not copy test names, logs, project paths, source code, secrets or private information.</p>
<p><label class="token-ack"><input id="repair-consent" type="checkbox" autocomplete="off"><span>I am authorized by the project owner to prepare a generalized repair contribution. Participation is optional.</span></label></p>
<p><label class="token-ack"><input id="repair-equivalent" type="checkbox" autocomplete="off"><span>I checked that the configuration, environment and test purpose are equivalent and the fix did not disable checks.</span></label></p>
<div class="actions"><button id="repair-check" type="button">Check evidence and preview contribution</button></div>
<p id="repair-status" role="status" aria-live="polite"></p><pre id="repair-preview" tabindex="0"></pre><p>Review digest:</p><pre id="repair-digest" tabindex="0"></pre>
<p><label class="token-ack"><input id="repair-reviewed" type="checkbox" autocomplete="off" disabled><span>I reviewed this exact card and destination and confirm it contains no private or unauthorized content.</span></label></p>
<div class="actions"><button id="repair-copy" type="button" disabled>Copy reviewed contribution</button><button id="repair-copy-digest" type="button" disabled>Copy review digest</button><a id="repair-open-intake" target="_blank" rel="noopener noreferrer" hidden>Open isolated intake</a></div>
<p>Nothing is sent from this dashboard. Copy the card and digest into the separate trusted intake review page, or use the authorized CLI with a private mode-0600 file. Public enrollment is not activated.</p></details>`;
