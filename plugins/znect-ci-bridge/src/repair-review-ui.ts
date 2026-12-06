// Optional local-only repair preparation. No external fetch or contribution credential.
export const REPAIR_REVIEW_HELPERS=String.raw`
function repairNeed(ok){if(!ok)throw Error("repair_evidence_unavailable");}
function repairRecord(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);}
function repairUuid(x){return typeof x==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);}
function repairName(x){return typeof x==="string"&&x.length>0&&x.length<=160&&x===x.trim()&&!/[\u0000-\u001f\u007f]/.test(x);}
function repairRun(data,p,c,id,expected,wname,jname){
 repairNeed(repairRecord(data)&&data.project?.id===p&&data.project?.provider==="circleci"&&data.connection?.id===c&&data.connection?.provider==="circleci");
 const r=data.run,s=data.diagnostics_summary,b=data.network_budget;
 repairNeed(r?.id===id&&r.projectId===p&&r.providerPhase==="ended"&&(expected==="failure"?["failed","failure"].includes(r.status):r.status==="success"));
 repairNeed(typeof r.commitSha==="string"&&/^[a-f0-9]{40}$/.test(r.commitSha)&&repairName(r.branch)&&typeof r.createdAt==="string"&&Number.isFinite(Date.parse(r.createdAt)));
 repairNeed(s?.incomplete===false&&s.workflows_truncated===false&&s.jobs_truncated===false&&s.jobs_unavailable===false&&b?.limit_reached===false&&!b.upstream_rate_limited);
 repairNeed(Array.isArray(data.workflows)&&data.workflows.length>0&&data.workflows.length<=10&&s.workflows_total===data.workflows.length&&s.workflows_inspected===data.workflows.length);
 const workflows=new Set(),jobs=new Set();let selected;
 for(const entry of data.workflows){
  const w=entry?.workflow;
  repairNeed(repairUuid(w?.id)&&w.runId===id&&!workflows.has(w.id)&&repairName(w.name));
  workflows.add(w.id);
  repairNeed(entry.jobs_status==="available"&&entry.jobs_truncated===false&&Array.isArray(entry.jobs)&&entry.jobs.length<=40&&entry.jobs_total===entry.jobs.length);
  for(const j of entry.jobs){
   repairNeed(repairUuid(j?.id)&&j.projectId===p&&j.runId===id&&j.workflowId===w.id&&!jobs.has(j.id));jobs.add(j.id);
   if(w.name===wname&&j.name===jname){repairNeed(!selected);selected={id:j.id,status:j.status,workflow:w.id};}
  }
 }
 repairNeed(data.workflows.filter(x=>x.workflow.name===wname).length===1&&selected);
 repairNeed(expected==="failure"?["failed","failure"].includes(selected.status):["success","succeeded"].includes(selected.status));
 return {id,revision:r.commitSha,branch:r.branch,created:Date.parse(r.createdAt),job:selected.id};
}
function repairTestSet(data,p,c,job,expected){
 repairNeed(data?.job_id===job&&data.project_id===p&&data.connection_id===c&&data.read_only===true&&data.data_trust==="untrusted_ci_output"&&data.format==="jsonl"&&data.truncated===false);
 repairNeed(data.network_budget?.limit_reached===false&&!data.network_budget.upstream_rate_limited&&typeof data.results==="string"&&data.results.length<=40000);
 const out=new Map();let failures=0;
 for(const line of data.results.split(/\r?\n/)){
  if(!line.trim())continue;
  const r=JSON.parse(line);
  repairNeed(repairRecord(r)&&repairName(r.name)&&typeof (r.classname??r.className??"")==="string"&&typeof (r.file??"")==="string");
  const cls=r.classname??r.className??"",file=r.file??"";
  repairNeed(cls.length<=512&&file.length<=1024&&(r.execution===undefined||Number.isSafeInteger(r.execution)&&r.execution>=0&&r.execution<=10000));
  const k=JSON.stringify([cls,r.name,file,r.execution??null]),status=r.result??r.status;
  repairNeed(!out.has(k)&&out.size<2000&&["success","passed","pass","failure","failed","error"].includes(status));
  const pass=["success","passed","pass"].includes(status);if(!pass)failures++;
  out.set(k,pass);
 }
 repairNeed(out.size>0&&(expected==="failure"?failures>0:failures===0));
 return {out,failures};
}
async function prepareCircleRepairEvidence(read,scope,selection,isCurrent){
 const p=scope?.project,c=scope?.connection,a=selection?.before,b=selection?.after,w=selection?.workflow,j=selection?.job;
 repairNeed(typeof p==="string"&&/^[a-z0-9][a-z0-9-]{1,62}$/.test(p)&&typeof c==="string"&&/^[a-z0-9][a-z0-9-]{1,62}$/.test(c));
 repairNeed(repairUuid(a)&&repairUuid(b)&&a!==b&&repairName(w)&&repairName(j));
 const q="?"+new URLSearchParams({project_id:p,connection_id:c});
 async function get(path){repairNeed(isCurrent());const value=await read(path);repairNeed(isCurrent());return value;}
 const before=repairRun(await get("/api/v1/runs/"+a+q),p,c,a,"failure",w,j);
 const after=repairRun(await get("/api/v1/runs/"+b+q),p,c,b,"success",w,j);
 repairNeed(before.revision!==after.revision&&before.job!==after.job&&before.branch===after.branch&&before.created<after.created);
 const prior=repairTestSet(await get("/api/v1/jobs/"+before.job+"/tests"+q+"&max_chars=40000"),p,c,before.job,"failure");
 const next=repairTestSet(await get("/api/v1/jobs/"+after.job+"/tests"+q+"&max_chars=40000"),p,c,after.job,"success");
 repairNeed(prior.out.size===next.out.size&&[...prior.out.keys()].every(k=>next.out.has(k)&&next.out.get(k)===true));
 // No raw log, test name, branch, project title, or provider credential returned.
 // Job/run identity remains local. This is observed evidence, not proof of ancestry,
 // equivalent config, provider full test coverage or the causal effect of a patch.
 return {provider:"circleci",before:{revision:before.revision,run_id:a,result:"failure",tests_passed:false},after:{revision:after.revision,run_id:b,result:"success",tests_passed:true},observed:{tests:prior.out.size,failed_before:prior.failures,failed_after:0,scope:"same_observed_test_identity_set",causality_verified:false,execution_equivalence_verified:false}};
}
async function buildRepairPreview(evidence,selection,repo,origin,knowledge,cryptoApi){
 const url=new URL(origin);
 repairNeed(url.protocol==="https:"&&!url.username&&!url.password&&url.pathname==="/"&&!url.search&&!url.hash&&url.origin===origin&&origin.length<=512);
 const sensitive=/(?:https?[:/]|www\.|(?:gh[pousr]_|github_pat_|sk-|AKIA|ASIA)|(?:password|passwd|secret|token|private.key|authorization|bearer)\s*[:= ]|[A-Za-z0-9_+/-]{28,}|(?:^|\s)(?:\/|[A-Za-z]:\/)|\.git\b|\b(?:\d{1,3}\.){3}\d{1,3}\b)/i;
 const categories=["configuration","dependency","compilation","test","network","resource","permission","infrastructure","security"];
 const tools=["gradle","jdk","android-sdk","node","npm","typescript","python","rust","cmake","git","circleci","github-actions","other"];
 repairNeed(evidence?.provider==="circleci"&&evidence.observed?.scope==="same_observed_test_identity_set"&&evidence.observed.failed_before>0&&evidence.observed.failed_after===0);
 repairNeed(repairRecord(knowledge)&&Object.keys(knowledge).sort().join("|")==="category|limitations|remedy|signature|symptom|tool|verification|version");
 repairNeed(categories.includes(knowledge.category)&&tools.includes(knowledge.tool));
 repairNeed(typeof knowledge.signature==="string"&&/^[a-z][a-z0-9_-]{2,63}$/.test(knowledge.signature)&&knowledge.signature===knowledge.signature.trim()&&!sensitive.test(knowledge.signature));
 repairNeed(typeof knowledge.version==="string"&&/^(?:[0-9]{1,4}(?:\.[0-9]{1,4}){0,3}|unknown)$/.test(knowledge.version)&&knowledge.version===knowledge.version.trim());
 for(const key of ["symptom","remedy","verification","limitations"]){const v=knowledge[key];repairNeed(typeof v==="string"&&/^[A-Za-z0-9][A-Za-z0-9 ,.;:()_+/-]{0,319}$/.test(v)&&v===v.trim()&&!sensitive.test(v));}
 const prose=[knowledge.signature,knowledge.symptom,knowledge.remedy,knowledge.verification,knowledge.limitations].join(" ").toLowerCase();
 const privateIds=[repo,...repo.split("/"),selection.workflow,selection.job,selection.workflow+" / "+selection.job,evidence.before.revision,evidence.after.revision,evidence.before.run_id,evidence.after.run_id].map(x=>x.toLowerCase()).filter(x=>x.length>=6);
 repairNeed(privateIds.every(x=>!prose.includes(x)));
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
 const keys=["category","signature","tool","version","symptom","remedy","verification","limitations"];
 const fields=["before","after","workflow","job","repository","origin","consent","equivalent",...keys];
 function reset(){generation++;if(controller)controller.abort();controller=null;pending=null;node("preview").textContent="";node("digest").textContent="";node("status").textContent="";node("check").disabled=false;node("copy").disabled=true;node("reviewed").checked=false;node("reviewed").disabled=true;}
 for(const id of fields)node(id).addEventListener("input",reset);
 root.addEventListener("toggle",function(){if(!root.open)reset();});
 node("reviewed").addEventListener("change",function(){node("copy").disabled=!(pending&&pending.current()&&node("reviewed").checked);});
 node("check").addEventListener("click",async function(){
  reset();const s=getScope();if(!s||!node("consent").checked||!node("equivalent").checked){node("status").textContent=translate("Explicit permission and equivalent checks are required.");return;}
  const repo=node("repository").value.trim();
  if(!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo)){node("status").textContent=translate("Enter the private repository identity for local review.");return;}
  const selection={before:node("before").value.trim(),after:node("after").value.trim(),workflow:node("workflow").value.trim(),job:node("job").value.trim()};
  const serial=generation,abort=new AbortController();controller=abort;node("check").disabled=true;
  const current=()=>{const n=getScope();return generation===serial&&!!n&&n.project===s.project&&n.connection===s.connection&&n.version===s.version&&node("consent").checked&&node("equivalent").checked&&!abort.signal.aborted;};
  try{
   const evidence=await prepareCircleRepairEvidence(path=>read(path,abort.signal),s,selection,current);if(!current())return;
   const knowledge=Object.fromEntries(keys.map(k=>[k,node(k).value.trim()]));
   const result=await buildRepairPreview(evidence,selection,repo,node("origin").value.trim(),knowledge,window.crypto);if(!current())return;
   pending={serialized:JSON.stringify(result.preview,null,2),digest:result.digest,current};node("preview").textContent=pending.serialized;node("digest").textContent=pending.digest;node("reviewed").disabled=false;
   node("status").textContent=translate("Observed failed and passed tests matched. Review the exact minimized card; nothing was sent. Causality requires separate review.");
  }catch{if(current())node("status").textContent=translate("Evidence incomplete or contribution invalid. Nothing was prepared or sent.");}
  finally{if(generation===serial){controller=null;node("check").disabled=false;}}
 });
 node("copy").addEventListener("click",async function(){const item=pending;if(!item||!item.current()||!node("reviewed").checked||node("preview").textContent!==item.serialized||node("digest").textContent!==item.digest)return;try{await navigator.clipboard.writeText(item.serialized);if(item===pending)node("status").textContent=translate("Reviewed contribution copied. Nothing sent. Save privately for the separate submit command.");}catch{if(item===pending)node("status").textContent=translate("Clipboard unavailable. Nothing sent.");}});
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
<label for="repair-verification">verification</label><input id="repair-verification" autocomplete="off" maxlength="320">
<label for="repair-limitations">limitations</label><input id="repair-limitations" autocomplete="off" maxlength="320">
<p>Use short generalized English descriptions in this pilot. Do not copy test names, logs, project paths, source code, secrets or private information.</p>
<p><label class="token-ack"><input id="repair-consent" type="checkbox" autocomplete="off"><span>I am authorized by the project owner to prepare a generalized repair contribution. Participation is optional.</span></label></p>
<p><label class="token-ack"><input id="repair-equivalent" type="checkbox" autocomplete="off"><span>I checked that the configuration, environment and test purpose are equivalent and the fix did not disable checks.</span></label></p>
<div class="actions"><button id="repair-check" type="button">Check evidence and preview contribution</button></div>
<p id="repair-status" role="status" aria-live="polite"></p><pre id="repair-preview" tabindex="0"></pre><p>Review digest:</p><pre id="repair-digest" tabindex="0"></pre>
<p><label class="token-ack"><input id="repair-reviewed" type="checkbox" autocomplete="off" disabled><span>I reviewed this exact card and destination and confirm it contains no private or unauthorized content.</span></label></p>
<div class="actions"><button id="repair-copy" type="button" disabled>Copy reviewed contribution</button></div>
<p>Nothing is sent from this dashboard. Save the reviewed preview in a private mode-0600 file and use the separate authorized repair-contribution CLI submit command with its digest. Public enrollment is not activated.</p></details>`;
