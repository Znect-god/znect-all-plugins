// Self-contained browser code: also executed by the regression suite in a VM.
// No network destination is taken from an upstream response.
export const REPORT_EXPORT_HELPERS = String.raw`
async function prepareAssistantExport(read,projectId,connectionId,profile,isCurrent){
  var check=function(){if(!isCurrent())throw new Error("Export cancelled because the connection changed.");};
  var scope="project_id="+encodeURIComponent(projectId)+"&connection_id="+encodeURIComponent(connectionId);
  var uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  var record=function(x){return x!==null&&typeof x==="object"&&!Array.isArray(x);};
  if(profile!=="summary"&&profile!=="diagnostic"&&profile!=="intelligent")throw new Error("Unknown export profile.");
  check();
  var report=await read("/api/v1/report?run_limit=10&event_limit=20&after=0&"+scope);
  check();
  if(!record(report)||report.service!=="znect-ci-bridge"||report.report_version!==1||
     report.project?.id!==projectId||report.connection?.id!==connectionId||
     !record(report.runs)||!Array.isArray(report.runs.items)||report.runs.items.length>10||
     !record(report.completeness))throw new Error("Unexpected report version or project identity.");
  var items=report.runs.items;
  var seen=new Set();
  for(var run of items){
    if(!record(run)||typeof run.id!=="string"||!uuid.test(run.id)||run.projectId!==projectId||seen.has(run.id))throw new Error("Invalid or duplicate run identity.");
    seen.add(run.id);
  }
  var status=function(s){return ["success","succeeded","failed","failure","running","created","pending","queued","started","canceled","cancelled","on_hold","not_run"].includes(s)?s:"unknown";};
  var failed=items.filter(function(run){return run.status==="failed"||run.status==="failure";});
  var notRunCount=items.filter(function(run){return run.status==="not_run";}).length;
  // An ended phase, missing status or unknown provider value cannot prove a
  // run is not failed. Do not fetch a guessed diagnostic, or claim completeness.
  var unclassifiedStatusCount=items.filter(function(run){return status(run.status)==="unknown";}).length;
  var diagnostics=[];
  var stopped=false;
  var partial=unclassifiedStatusCount>0;
  if(profile!=="summary"){
    for(var run of failed.slice(0,3)){
      check();
      if(stopped){diagnostics.push({run_id:run.id,error:"skipped_after_rate_limit"});partial=true;continue;}
      try{
        var data=await read("/api/v1/diagnostics/"+encodeURIComponent(run.id)+"?"+scope+"&mode=observed"+(profile==="intelligent"?"&analysis=rules-v1":""));
        check();
        if(!record(data)||data.project?.id!==projectId||data.connection?.id!==connectionId||
           data.run?.id!==run.id||data.run?.projectId!==projectId)throw new Error("Diagnostic identity mismatch.");
        // The provider outcome can change between the list and subsequent
        // diagnostic observation (for example during reruns). Preserve both
        // observations, but do not claim a coherent failed-run export.
        var observedStatus=data.run?.status;
        var statusRelation=["failed","failure"].includes(observedStatus)?"consistent":
          status(observedStatus)!=="unknown"?"changed":"unverified";
        diagnostics.push({run_id:run.id,report:data,...(statusRelation==="consistent"?{}:{run_status_relation:statusRelation})});
        if(statusRelation!=="consistent"||data.response_truncated===true||data.diagnostics_summary?.incomplete!==false||data.network_budget?.limit_reached===true)partial=true;
        if(profile==="intelligent"&&(data.intelligent_diagnostics?.analysis_version!==1||
           data.intelligent_diagnostics?.status!=="available"||data.intelligent_diagnostics?.coverage?.incomplete!==false))partial=true;
        if(data.network_budget?.upstream_rate_limited===true){stopped=true;partial=true;}
      }catch(error){
        check();
        stopped=error?.status===429;
        diagnostics.push({run_id:run.id,error:stopped?"rate_limited":"diagnostic_unavailable"});partial=true;
      }
    }
  }
  // The endpoint has fixed request limits (10 runs, 20 scanned events).
  // Reconcile returned/failed/scanned counts and limit flags with the actual
  // rows; a partial or contradictory observation cannot become a complete
  // export merely because its aggregate completeness flags were false.
  var runCountsConsistent=report.runs.requested===10&&report.runs.returned===items.length&&
    report.runs.failed_count===failed.length&&report.completeness.runs_limited===(items.length===10);
  var events=report.events;
  // Events are filtered by connection after scanning the project store.
  // Therefore returned can be less than scanned, but never greater.
  var eventCountsConsistent=record(events)&&typeof events.available==="boolean"&&events.requested===20&&
    Array.isArray(events.items)&&events.returned===events.items.length&&Number.isSafeInteger(events.scanned)&&
    events.scanned>=events.returned&&events.scanned<=20&&(events.available||events.scanned===0)&&
    report.completeness.events_available===events.available&&
    report.completeness.events_limited===(events.available&&events.scanned===20);
  var complete=report.response_truncated!==true&&runCountsConsistent&&eventCountsConsistent&&report.completeness.runs_limited===false&&
    report.completeness.events_limited===false&&events.available===true&&
    report.network_budget?.limit_reached!==true&&report.network_budget?.upstream_rate_limited!==true;
  var handoff={mode:"user_reviewed_json_attachment",automatic_api_access:false,mcp_required:false,
    bearer_token_included:false,test_summary_count_scope:"observed_records"};
  if(profile==="summary"){
    // Allowlist only identity and known status fields, omit commit text, raw logs, artifacts and events.
    var safeRuns=items.map(function(r){return {id:r.id,projectId:projectId,status:status(r.status),
      ...(typeof r.commitSha==="string"&&/^[a-f0-9]{40}$/i.test(r.commitSha)?{commitSha:r.commitSha}:{}),
      ...(typeof r.createdAt==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(r.createdAt)?{createdAt:r.createdAt}:{})};});
    report={service:"znect-ci-bridge",report_version:1,data_trust:"untrusted_ci_output",provider:"circleci",permissions:"read-only",
      project:{id:projectId},connection:{id:connectionId},runs:{items:safeRuns,returned:safeRuns.length,failed_count:failed.length,not_run_count:notRunCount,unclassified_status_count:unclassifiedStatusCount},
      completeness:{runs_limited:report.completeness.runs_limited!==false,run_counts_consistent:runCountsConsistent,events_available:false,events_omitted:true,diagnostics_omitted:true,diagnostics_scope:"none",not_run_diagnostics_omitted:notRunCount,unclassified_status_count:unclassifiedStatusCount,export_complete:false}};
  }else{
    report.diagnostics=diagnostics;
    // This profile deliberately fetches failed-run diagnostics only. A
    // not_run pipeline is not a failed executed job; disclose the omission
    // without reclassifying the requested observed scope as incomplete.
    report.runs.not_run_count=notRunCount;
    report.runs.unclassified_status_count=unclassifiedStatusCount;
    report.completeness.unclassified_status_count=unclassifiedStatusCount;
    report.completeness.run_counts_consistent=runCountsConsistent;
    report.completeness.event_counts_consistent=eventCountsConsistent;
    report.completeness.diagnostics_scope="failed_runs_only";
    report.completeness.not_run_diagnostics_omitted=notRunCount;
    var returned=diagnostics.filter(function(item){return !!item.report;}).length;
    report.completeness.diagnostics_included=returned===failed.length&&unclassifiedStatusCount===0;
    report.completeness.diagnostics_returned=returned;
    report.completeness.diagnostics_limited=failed.length>3;
    report.completeness.diagnostics_partial=partial;
    report.completeness.export_complete=complete&&returned===failed.length&&!partial;
  }
  report.assistant_handoff=handoff;
  report.export_profile=profile;
  report.export_generated_at=new Date().toISOString();
  report.read_only=true;
  var serialized=JSON.stringify(report,null,2);
  var encoder=new TextEncoder();
  // Keep the run list and as many whole diagnostic reports as fit. Never truncate JSON
  // or silently claim completeness. Omit the oldest fetched details first.
  if(profile!=="summary"&&encoder.encode(serialized).length>600000){
    var omitted=0;
    for(var i=diagnostics.length-1;i>=0&&encoder.encode(serialized).length>600000;i--){
      if(!diagnostics[i].report)continue;
      diagnostics[i]={run_id:diagnostics[i].run_id,error:"omitted_export_size_limit"};
      omitted++;
      report.completeness.diagnostics_included=false;
      report.completeness.diagnostics_returned=diagnostics.filter(function(item){return !!item.report;}).length;
      report.completeness.diagnostics_partial=true;
      report.completeness.diagnostics_size_limited=true;
      report.completeness.diagnostics_omitted_for_size=omitted;
      report.completeness.export_complete=false;
      serialized=JSON.stringify(report,null,2);
    }
  }
  if(encoder.encode(serialized).length>600000)throw new Error("The combined assistant report exceeds the 600 KB export limit. Choose the summary profile.");
  check();
  return {serialized:serialized,complete:report.completeness.export_complete===true,profile:profile,bytes:encoder.encode(serialized).length,runs:items.length,failed:failed.length,notRun:notRunCount,diagnostics:profile==="summary"?0:report.completeness.diagnostics_returned,diagnosticsOmitted:profile==="summary"};
}
// Compact snapshots are scoped to a single run. Delta is a comparison hint,
// not an immutable log snapshot. Never combine unrelated sections or scopes.
function prepareCompactPreview(data,project,connection,run,previous){
  var fail=function(){throw Error("Analysis unavailable or invalid.");};
  var pattern=/^v1\.[a-f0-9]{64}\.[a-f0-9]{64}\.[a-f0-9]{64}$/;
  if(!data||data.service!=="znect-ci-bridge"||data.report_format!=="compact-v1"||data.diagnostic_report_version!==1||data.read_only!==true||data.data_trust!=="untrusted_ci_output"||data.response_truncated===true||data.project?.id!==project||data.project.provider!=="circleci"||data.connection?.id!==connection||data.connection.provider!=="circleci"||data.run?.id!==run||data.run.projectId!==project||data.checkpoint_kind!=="client_comparison_hint"||!pattern.test(data.checkpoint)||data.completeness?.checkpoint_supported!==true||data.completeness.immutable_log_snapshot!==false||data.completeness.raw_details_omitted!==true||data.completeness.full_report_requires_new_read!==true||typeof data.completeness.incomplete!=="boolean")fail();
  var sections=["diagnostics_summary","intelligent_diagnostics"],unchanged=data.unchanged_sections;
  if(!Array.isArray(unchanged)||unchanged.length>2||new Set(unchanged).size!==unchanged.length||!unchanged.every(x=>sections.includes(x)))fail();
  var parts=data.checkpoint.split("."),prior;
  if(previous){
    if(previous.project?.id!==project||previous.connection?.id!==connection||previous.run?.id!==run||!pattern.test(previous.checkpoint)||data.delivery!=="delta")fail();
    prior=previous.checkpoint.split(".");if(parts[1]!==prior[1])fail();
  }else if(data.delivery!=="full"||unchanged.length)fail();
  var full={...data,delivery:"full",unchanged_sections:[]};
  for(var i=0;i<sections.length;i++){
    var key=sections[i],same=unchanged.includes(key);
    if(previous&&(parts[i+2]===prior[i+2])!==same)fail();
    if(same){if(!previous||Object.prototype.hasOwnProperty.call(data,key)||!previous[key])fail();full[key]=previous[key];}
    else if(!data[key]||typeof data[key]!=="object"||Array.isArray(data[key]))fail();
  }
  // A delta's unchanged sections are still evidence from its reconstructed
  // report. Never preview/save a complete receipt contradicted by that evidence
  // or an explicitly exhausted current request budget.
  if(data.completeness.incomplete===false&&
     (full.diagnostics_summary.incomplete!==false||full.intelligent_diagnostics.coverage?.incomplete!==false||
      data.network_budget?.limit_reached===true||data.network_budget?.upstream_rate_limited===true))fail();
  var serialized=JSON.stringify(data,null,2),bytes=new TextEncoder().encode(serialized).length;
  if(bytes>600000)fail();
  return {serialized:serialized,bytes:bytes,complete:!data.completeness.incomplete,profile:data.delivery==="delta"?"delta":"compact",checkpoint:data.checkpoint,baseline:previous?.checkpoint||null,unchanged:unchanged.length,full:full};
}
`;

// Explicit, local, bounded handoff of the exact reviewed preview. No network or AI action.
export const REVIEWED_JSON_SAVE_HELPER=String.raw`
function requestReviewedJsonDownload(serialized,project){
  if(typeof serialized!=="string"||!serialized||typeof project!=="string"||!project)return "Browser download could not be started.";
  if(serialized.length>600000)return "Export exceeds the size limit.";
  var blob,url,link;
  try{
    blob=new Blob([serialized],{type:"application/json"});
    if(blob.size>600000)return "Export exceeds the size limit.";
    url=URL.createObjectURL(blob);link=document.createElement("a");
    link.href=url;link.download="znect-ci-report-"+project.replace(/[^A-Za-z0-9_-]/g,"-").slice(0,100)+"-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
    document.body.appendChild(link);link.click();
  }catch{if(url)URL.revokeObjectURL(url);return "Browser download could not be started.";}
  finally{if(link)link.remove();}
  window.setTimeout(function(){URL.revokeObjectURL(url);},1000);
  return "Browser download requested. Check the browser download manager; completion is not confirmed.";
}
`;


// Browser handoff for one exact-run export. No giant JSON preview, no provider
// URL or credentials in a link. Verify the scoped response and every wire byte
// before constructing a private local download.
export const FULL_RUN_REPORT_HELPER=String.raw`
async function verifiedFullRunBlob(response,scope,current,signal){
  function fail(){throw Error("Full report verification failed.");}
  function check(){if(signal.aborted||!current())throw Error("Full report cancelled.");}
  var reader,ended=false;
  try{
    check();
    var h=k=>response.headers.get("x-znect-report-"+k),sizeText=h("bytes"),size=Number(sizeText),digest=h("sha256"),length=response.headers.get("content-length");
    if(response.status!==200||response.redirected||!response.body||!/^application\/octet-stream(?:\s*;|$)/i.test(response.headers.get("content-type")||"")||
      h("format")!=="observed-run-export-v1"||h("project")!==scope.project||h("connection")!==scope.connection||h("run")!==scope.run||
      !/^[1-9]\d*$/.test(sizeText||"")||!Number.isSafeInteger(size)||size>64*1024*1024||!/[a-f0-9]{64}/.test(digest||"")||digest.length!==64||
      response.headers.has("content-range")||(response.headers.get("content-encoding")&&!/^identity$/i.test(response.headers.get("content-encoding")))||
      (length!==null&&(!/^(?:0|[1-9]\d*)$/.test(length)||Number(length)!==size)))fail();
    var bytes=new Uint8Array(size),offset=0;
    reader=response.body.getReader();
    // A stalled body reader must not retain an export after the owner has
    // cancelled or the request deadline has expired, even if the body ignores
    // its original fetch signal. Do not await best-effort cleanup.
    var readNext=()=>new Promise((resolve,reject)=>{
      var stop=()=>{signal.removeEventListener("abort",stop);reject(Error("Full report cancelled."));};
      if(signal.aborted){stop();return;}
      signal.addEventListener("abort",stop,{once:true});
      reader.read().then(part=>{signal.removeEventListener("abort",stop);resolve(part);},error=>{signal.removeEventListener("abort",stop);reject(error);});
    });
    for(;;){check();var part=await readNext();check();if(part.done){ended=true;break;}if(!(part.value instanceof Uint8Array)||part.value.length>size-offset)fail();bytes.set(part.value,offset);offset+=part.value.length;}
    if(offset!==size)fail();
    var hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
    check();if(hash!==digest)fail();
    return new Blob([bytes],{type:"application/json"});
  }finally{if(reader){if(!ended)try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}else if(response.body)try{void response.body.cancel().catch(()=>{});}catch{}}
}
function saveFullRunBlob(blob,scope){
  if(!(blob instanceof Blob)||blob.size<1||blob.size>64*1024*1024)return false;
  var url,link;
  try{url=URL.createObjectURL(blob);link=document.createElement("a");link.href=url;link.download="ci-report-"+scope.project+"-"+scope.run+".json";document.body.appendChild(link);link.click();}
  catch{if(url)URL.revokeObjectURL(url);return false;}
  finally{if(link)link.remove();}
  window.setTimeout(function(){URL.revokeObjectURL(url);},30000);return true;
}
`;
