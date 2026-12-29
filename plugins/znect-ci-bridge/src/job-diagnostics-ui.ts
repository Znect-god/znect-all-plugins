// Shared browser diagnostic path construction and response validation, executed in VM tests.
export const JOB_DIAGNOSTICS_HELPERS=String.raw`
function validJobId(id){return typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);}
function jobInteger(n,max){return Number.isSafeInteger(n)&&n>=0&&n<=max;}
function binaryArtifactPath(path){return typeof path==="string"&&!!path&&path.length<=512&&!path.split("/").some(function(p){return !p||p==="."||p==="..";})&&!/[\\\u0000-\u001f\u007f]/.test(path)&&!/(?:^|[/._-])(?:secrets?|credentials?|passwords?|tokens?|private[-_]?keys?)(?:[/._-]|$)/i.test(path);}
function diagnosticArtifactPath(path){return binaryArtifactPath(path)&&/\.(?:xml|json|jsonl|txt|log)$/i.test(path);}
function jobDiagnosticPath(id,project,connection,operation,choice){
 if(!validJobId(id)||typeof project!=="string"||!project||typeof connection!=="string"||!connection||!["details","logs","tests","artifacts","artifact"].includes(operation))throw Error("Invalid job selection.");
 var query=new URLSearchParams({project_id:project,connection_id:connection});
 if(operation==="logs"){
   if(!choice||!jobInteger(choice.step,100000)||!jobInteger(choice.execution,10000)||!["stdout","stderr"].includes(choice.stream))throw Error("Invalid diagnostic selection.");
   query.set("step_num",String(choice.step));query.set("execution",String(choice.execution));query.set("stream",choice.stream);
 }
 if(operation==="artifact"){
   if(!choice||!diagnosticArtifactPath(choice.path)||(choice.execution!==undefined&&!jobInteger(choice.execution,10000)))throw Error("Invalid diagnostic selection.");
   query.set("artifact_path",choice.path);if(choice.execution!==undefined)query.set("execution",String(choice.execution));
 }
 if(["logs","tests","artifact"].includes(operation))query.set("max_chars","30000");
 return "/api/v1/jobs/"+encodeURIComponent(id)+(operation==="details"?"":"/"+operation)+"?"+query.toString();
}
function validateJobResponse(data,id,project,connection,operation,choice){
 if(!data||data.job_id!==id||data.project_id!==project||data.connection_id!==connection||data.read_only!==true||data.data_trust!=="untrusted_ci_output")throw Error("Diagnostic identity mismatch.");
 if(operation==="details"&&data.job?.id!==id)throw Error("Diagnostic identity mismatch.");
 if(operation==="logs"&&(data.step_num!==choice.step||data.execution!==choice.execution||data.stream!==choice.stream))throw Error("Diagnostic identity mismatch.");
 if(operation==="artifact"&&(data.artifact_path!==choice.path||(choice.execution!==undefined&&data.execution!==choice.execution)))throw Error("Diagnostic identity mismatch.");
 return data;
}
// Accept only server-owned codes and fixed shape vocabulary, never raw provider messages.
function jobFailureSummary(data){
 var codes=["job_provider_rate_limit","job_detail_identity","job_project_ownership","job_workflow_ownership","job_step_shape","job_execution_shape","job_execution_index","job_execution_steps","job_execution_limit","job_execution_array_entries","job_execution_object_keys","job_execution_outer_type","job_provider_not_found","job_provider_auth","job_provider_budget","job_detail_unavailable","circleci_rate_limited"];
 if(!data||!codes.includes(data.code))return null;
 var result={code:data.code};
 var keys=["index","execution","num","number","node_index","execution_index","parallel_execution_index","parallel_run_index","parallel_index","run_index","parallel_run","position","id","steps","actions","parallelism","job_parallelism"];
 var kinds=["absent","null","array","integer","number","object","string","boolean","other"];
 if(typeof data.job_execution_schema==="string"&&data.job_execution_schema.length<=1024){
   var fields=data.job_execution_schema.split(";");
   if(fields.length===keys.length&&fields.every(function(field,i){var pair=field.split("=");return pair.length===2&&pair[0]===keys[i]&&kinds.includes(pair[1]);}))result.job_execution_schema=data.job_execution_schema;
 }
 return result;
}
function jobLogChoiceInventory(job){
 var choices=[],seen=new Set();
 for(var step of Array.isArray(job?.steps)?job.steps:[]){
   for(var action of Array.isArray(step?.actions)?step.actions:[]){
     var n=action?.stepNumber,e=step.execution;
     if(!jobInteger(n,100000)||!jobInteger(e,10000)||seen.has(n+":"+e))continue;
     // Display only: trim before the 120 UTF-16 unit cap. Mark abbreviation
     // without splitting a valid surrogate pair or altering step identity.
     var name=(typeof action.name==="string"&&action.name.trim()?action.name:typeof step.name==="string"&&step.name.trim()?step.name:"Step").trim();
     if(name.length>120){
       var prefix=name.slice(0,119),last=prefix.charCodeAt(prefix.length-1),next=name.charCodeAt(prefix.length);
       if(last>=0xd800&&last<=0xdbff&&next>=0xdc00&&next<=0xdfff)prefix=prefix.slice(0,-1);
       name=prefix+"…";
     }
     var failed=action.isInsignificant!==true&&["failed","failure"].some(function(status){return action.outcome===status||action.status===status;});
     seen.add(n+":"+e);choices.push({step:n,execution:e,label:name,...(failed?{failed:true}:{})});
   }
 }
 // Stable ordering: preserve provider order within failure/non-failure groups.
 // Apply the display cap only afterwards so late failed steps remain visible.
 var observed=choices.length,displayed=choices.sort(function(a,b){return Number(!!b.failed)-Number(!!a.failed);}).slice(0,200);
 return {choices:displayed,observed:observed,omitted:observed-displayed.length};
}
function jobLogChoices(job){return jobLogChoiceInventory(job).choices;}
// Keep only a choice that was displayed before and is still displayed in the newly accepted inventory.
function retainedLogChoiceIndex(previous,value,choices){
 if(typeof value!=="string"||!/^(?:0|[1-9][0-9]{0,2})$/.test(value))return -1;
 var prior=previous[Number(value)];if(!prior)return -1;
 return choices.findIndex(item=>item.step===prior.step&&item.execution===prior.execution);
}
function jobLogCoverageText(inventory,t,explicitlyIncomplete){
 return t("Displayed log steps / observed")+": "+inventory.choices.length+" / "+inventory.observed+
  (inventory.omitted?" · "+t("Other observed steps not shown")+": "+inventory.omitted:"")+
  (explicitlyIncomplete===true?" · "+t("Provider step inventory explicitly incomplete; the observed count is not a provider total."):"");
}
function jobLogChoiceLabel(item,translate){
 var tr=typeof translate==="function"?translate:function(text){return text;};
 return (item.failed?"⚠ "+tr("Failed step")+": ":"")+item.label+" · "+item.step+" / "+item.execution;
}
// Capability is accepted only from the authenticated bridge response.
function hasArtifactCatalogV2(info){
 var p=info?.diagnostic_protocol,c=p?.artifact_catalog_v2;
 if(!Array.isArray(p?.artifact_catalog_versions)||!p.artifact_catalog_versions.includes(2))return false;
 if(info?.service!=="znect-ci-bridge"||info?.client_authentication!=="verified_for_this_request"||c?.max_observed_rows!==1000||c.max_page_rows!==40||c.stateless_refetch!==true||c.snapshot_required_for_continuation!==true)throw Error("Invalid artifact catalog page.");
 return true;
}
function artifactCatalogArgs(previous,offset){
 var args={catalog_version:2,catalog_limit:40,catalog_offset:offset??0};
 if(previous)args.catalog_snapshot=previous.snapshot;
 return args;
}
function validateArtifactCatalogPage(data,args,previous){
 var c=data?.artifact_catalog,rows=data?.artifacts,offset=args.catalog_offset,limit=args.catalog_limit;
 if(data?.response_truncated===true||!c||c.format!=="artifact-catalog-v2"||!Array.isArray(rows)||
  typeof c.snapshot!=="string"||!/^[a-f0-9]{64}$/.test(c.snapshot)||c.offset!==offset||c.page_limit!==limit||
  !jobInteger(c.observed_total,1000)||!jobInteger(c.source_observed_rows,1000)||!jobInteger(c.excluded_rows,1000)||
  c.source_observed_rows!==c.observed_total+c.excluded_rows||offset>c.observed_total||(offset===c.observed_total&&offset!==0)||rows.length!==Math.min(limit,c.observed_total-offset)||
  c.end_offset!==offset+rows.length||c.next_offset!==(c.end_offset<c.observed_total?c.end_offset:null)||
  c.stateless_refetch!==true||c.selection_authority!==false||c.provider_catalog_complete!==false||
  typeof c.provider_pagination_verified!=="boolean"||
  c.coverage!==(c.provider_pagination_verified?"provider_pagination_end_observed":"provider_response_observed")||
  (previous&&(c.snapshot!==previous.snapshot||c.observed_total!==previous.observed_total||
    c.source_observed_rows!==previous.source_observed_rows||c.excluded_rows!==previous.excluded_rows||
    c.coverage!==previous.coverage||c.page_limit!==previous.page_limit)))throw Error("Invalid artifact catalog page.");
 var ids=new Set();
 for(var item of rows){
  if(typeof item?.id!=="string"||!item.id||ids.has(item.id)||!binaryArtifactPath(item.path)||
   (item.execution!==undefined&&!jobInteger(item.execution,10000))||(item.size!==undefined&&!jobInteger(item.size,Number.MAX_SAFE_INTEGER)))throw Error("Invalid artifact catalog page.");
  ids.add(item.id);
 }
 if(!c.provider_pagination_verified&&Array.isArray(data.artifact_transfer?.candidates)&&data.artifact_transfer.candidates.length)throw Error("Invalid artifact catalog page.");
 return c;
}
function artifactCatalogLabel(c,t){
 if(!c)return "";
 return t("Page")+" "+(Math.floor(c.offset/c.page_limit)+1)+"/"+Math.max(1,Math.ceil(c.observed_total/c.page_limit))+
  " · "+t("Observed artifacts")+": "+c.observed_total+
  (c.excluded_rows?" · "+t("Excluded entries")+": "+c.excluded_rows:"")+
  " · "+t(c.provider_pagination_verified?"Provider pagination end observed":"Provider catalog coverage unknown");
}
function jobArtifactChoices(artifacts){
 var choices=[],seen=new Set();
 for(var item of Array.isArray(artifacts)?artifacts:[]){
   if(!diagnosticArtifactPath(item?.path)||(item.execution!==undefined&&!jobInteger(item.execution,10000)))continue;
   var key=JSON.stringify([item.path,item.execution]);if(seen.has(key))continue;
   seen.add(key);choices.push({path:item.path,execution:item.execution});
   if(choices.length>=100)return choices;
 }
 return choices;
}
// A catalog entry is metadata, not permission to read or download.
// Use only the returned safe paths and exact validated descriptor identities.
function jobArtifactInventory(data,downloads=artifactDownloadChoices(data)){
 var choices=[],seen=new Set();
 for(const item of Array.isArray(data?.artifacts)?data.artifacts:[]){
   if(!binaryArtifactPath(item?.path)||(item.execution!==undefined&&!jobInteger(item.execution,10000)))continue;
   var key=JSON.stringify([item.path,item.execution]);if(seen.has(key))continue;seen.add(key);
   choices.push({path:item.path,execution:item.execution,size:jobInteger(item.size,Number.MAX_SAFE_INTEGER)?item.size:null,download:downloads.some(d=>d.path===item.path&&d.execution===(item.execution??null))});
   if(choices.length>=100)break;
 }
 return choices;
}
function sameArtifact(a,b){return !!a&&!!b&&a.path===b.path&&(a.execution??null)===(b.execution??null);}
// Filter existing, validated choices; retain original indexes for identity-bound reads.
function artifactFormat(path){
 if(diagnosticArtifactPath(path))return "text";
 if(/\.(?:zip|tar|gz|tgz|bz2|xz|7z|rar)$/i.test(path))return "archive";
 if(/\.(?:apk|aab)$/i.test(path))return "android";
 return "other";
}
function filterArtifactChoices(choices,query,format){
 var term=typeof query==="string"?query.slice(0,160).trim().toLowerCase():"";
 if(!["all","text","archive","android","other"].includes(format))return [];
 return choices.map(function(item,index){return {item:item,index:index};}).filter(function(row){return binaryArtifactPath(row.item?.path)&&(!term||row.item.path.toLowerCase().includes(term))&&(format==="all"||artifactFormat(row.item.path)===format);});
}
function artifactSelection(choices,value){
 if(typeof value!=="string"||!/^(?:0|[1-9]\d{0,3})$/.test(value))return undefined;
 var item=choices[Number(value)];return binaryArtifactPath(item?.path)?item:undefined;
}
// Only textContent is used. Filtering does not change identities, issue requests or enable capabilities.
function renderFilteredArtifacts(select,choices,query,format,label,create){
 var previous=select.value,rows=filterArtifactChoices(choices,query,format);
 select.replaceChildren();
 for(var row of rows){var option=create("option");option.value=String(row.index);option.textContent=label(row.item);select.appendChild(option);}
 if(rows.some(function(row){return String(row.index)===previous;}))select.value=previous;
 else select.value=rows.length?String(rows[0].index):"";
 return rows.length;
}
var BROWSER_ARTIFACT_LIMIT=3000000000, SMALL_ARTIFACT_LIMIT=8*1024*1024;
function hasArtifactDownload(info){
 var x=info?.artifact_download;
 return info?.service==="znect-ci-bridge"&&info?.client_authentication==="verified_for_this_request"&&
  x?.format==="opaque-binary-v1"&&x.method==="GET"&&x.route==="/api/v1/jobs/{job_id}/artifact-download"&&
  x.max_bytes===BROWSER_ARTIFACT_LIMIT&&x.requires_explicit_project_connection_and_path===true&&x.credentials_in_url===false;
}
function artifactDownloadChoices(data){
 var d=data?.artifact_transfer;
 if(d?.format!=="descriptor-v1"||d.method!=="GET"||d.route_template!=="/api/v1/jobs/{job_id}/artifact-download"||
  d.requires_separately_verified_web_access!==true||d.availability!=="not_checked"||d.raw_binary_in_mcp!==false||
  !Array.isArray(data.artifacts)||!Array.isArray(d.candidates)||data.artifacts.length>100||d.candidates.length>100)return [];
 var result=[],seen=new Set();
 for(var item of d.candidates){
  if(!binaryArtifactPath(item?.artifact_path)||(item.execution!==null&&!jobInteger(item.execution,10000))||(item.size_bytes!==null&&!jobInteger(item.size_bytes,BROWSER_ARTIFACT_LIMIT)))continue;
  var matches=data.artifacts.filter(a=>a?.path===item.artifact_path&&(item.execution===null||a.execution===item.execution));
  if(matches.length!==1||(matches[0].execution??null)!==item.execution||(matches[0].size??null)!==item.size_bytes)continue;
  var key=JSON.stringify([item.artifact_path,item.execution]);if(seen.has(key))continue;seen.add(key);
  result.push({path:item.artifact_path,execution:item.execution,size:item.size_bytes});
 }
 return result;
}
function artifactDownloadPath(id,project,connection,choice){
 if(!validJobId(id)||typeof project!=="string"||!project||typeof connection!=="string"||!connection||
  !binaryArtifactPath(choice?.path)||(choice.execution!==null&&!jobInteger(choice.execution,10000)))throw Error("Invalid artifact selection.");
 var query=new URLSearchParams({project_id:project,connection_id:connection,artifact_path:choice.path});
 if(choice.execution!==null)query.set("execution",String(choice.execution));
 return "/api/v1/jobs/"+encodeURIComponent(id)+"/artifact-download?"+query.toString();
}
function artifactFilename(path){
 var filename=path.split("/").pop().replace(/[^A-Za-z0-9._-]/g,"_").slice(-180);
 return filename&&filename!=="."&&filename!==".."?filename:"artifact.bin";
}
function artifactResponseLength(response,choice,maxBytes){
 var raw=response.headers.get("content-length"),encoding=response.headers.get("content-encoding");
 if(response.status!==200||response.headers.get("content-type")!=="application/octet-stream"||
  response.headers.get("content-disposition")!=='attachment; filename="'+artifactFilename(choice.path)+'"'||
  !raw||!/^(?:0|[1-9][0-9]{0,9})$/.test(raw)||response.headers.get("x-znect-artifact-size")!==raw||
  response.headers.has("content-range")||(encoding&&encoding.toLowerCase()!=="identity"))throw Error("Invalid binary response.");
 var length=Number(raw);
 if(!jobInteger(length,Math.min(maxBytes,BROWSER_ARTIFACT_LIMIT))||(choice.size!==null&&choice.size!==length))throw Error("Invalid binary response.");
 if(!response.body&&length!==0)throw Error("Invalid binary response.");
 return length;
}
// Commit a transactional sink only after exact EOF. Never collect a large file.
async function streamArtifactToSink(response,length,signal,sink,progress){
 var reader=null,received=0,committed=false;
 try{
  if(signal.aborted)throw Error("Artifact download cancelled.");
  if(response.body){
   reader=response.body.getReader();
   // A stalled body reader may not observe its fetch signal. Abort the
   // pending read promptly, then let the existing staging cleanup run.
   var readNext=()=>new Promise((resolve,reject)=>{
    var stop=()=>{signal.removeEventListener("abort",stop);reject(Error("Artifact download cancelled."));};
    if(signal.aborted){stop();return;}
    signal.addEventListener("abort",stop,{once:true});
    try{reader.read().then(part=>{signal.removeEventListener("abort",stop);resolve(part);},error=>{signal.removeEventListener("abort",stop);reject(error);});}
    catch(error){signal.removeEventListener("abort",stop);reject(error);}
   });
   for(;;){
    if(signal.aborted)throw Error("Artifact download cancelled.");
    var chunk=await readNext();
    if(signal.aborted)throw Error("Artifact download cancelled.");
    if(chunk.done)break;
    if(!ArrayBuffer.isView(chunk.value)||chunk.value.BYTES_PER_ELEMENT!==1||chunk.value.byteLength>length-received)throw Error("Invalid binary response.");
    await sink.write(chunk.value);
    if(signal.aborted)throw Error("Artifact download cancelled.");
    received+=chunk.value.byteLength;progress(received,length);
   }
  }
  if(signal.aborted||received!==length)throw Error("Incomplete artifact download.");
  await sink.close();committed=true;
 }finally{
  if(!committed){try{void (reader?reader.cancel():response.body?.cancel())?.catch(()=>{});}catch{}try{await sink.abort();}catch{}}
  try{reader?.releaseLock();}catch{}
 }
}

`;
